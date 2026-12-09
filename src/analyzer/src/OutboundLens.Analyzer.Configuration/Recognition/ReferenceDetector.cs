using System.Buffers;
using System.Globalization;
using System.Text;
using System.Text.RegularExpressions;

namespace OutboundLens.Analyzer.Configuration.Recognition;

/// <summary>A reference found in a value. Nothing here ever resolves one.</summary>
/// <param name="Token">What stands for the reference in <see cref="ReferencedText.Text"/>.</param>
/// <param name="Type">data-model.md ConfigurationFinding.references type.</param>
/// <param name="Name">The name, or null if it must not be shown (discovery rules section 5).</param>
/// <param name="Open">The text that opens this form, such as <c>${</c>.</param>
/// <param name="Close">The text that closes it.</param>
internal sealed record DetectedReference(string Token, string Type, string? Name, string Open, string Close)
{
    /// <summary>The reference as it may be shown: its form and, if allowed, its name. Never a default.</summary>
    public string Display(bool showName) => Open + (showName && Name is not null ? Name : "***") + Close;
}

/// <summary>A value with each of its references replaced by a token that parses like an ordinary word.</summary>
/// <param name="Text">The rewritten value. It no longer holds any reference name or default.</param>
/// <param name="References">In the order they appear.</param>
internal sealed record ReferencedText(string Text, IReadOnlyList<DetectedReference> References)
{
    public bool IsOneReference => References.Count == 1 && Text == References[0].Token;

    public bool StartsWithReference => References.Count > 0 && Text.StartsWith(References[0].Token, StringComparison.Ordinal);
}

/// <summary>Discovery rules section 5: placeholders, environment variables and secret-store references.</summary>
internal static partial class ReferenceDetector
{
    private const int MaxNameLength = 64;

    private const int LongRunLength = 20;

    /// <summary>A reference where a port belongs is replaced by a number from this one up, so it still parses.</summary>
    private const int FirstPortToken = 65000;

    private const int MaxReferences = 20;

    private const string KeyVaultName = "Key Vault reference";

    private static readonly SearchValues<char> _afterShellName = SearchValues.Create(":-=?+|");

    [GeneratedRegex(
        "(?<vault>@Microsoft\\.KeyVault\\([^)]*\\)"
        + "|\\{vault:[^}]*\\}"
        + "|https://[A-Za-z0-9-]+\\.vault\\.azure\\.net/secrets/[^\\s;,\"']*)"
        + "|\\#\\{(?<octo>[^{}]+)\\}\\#"
        + "|\\{\\{(?<mustache>[^{}]+)\\}\\}"
        + "|\\$\\{(?<shell>(?>[^{}]+|\\{(?<depth>)|\\}(?<-depth>))*(?(depth)(?!)))\\}"
        + "|\\$\\((?<msbuild>[^()]+)\\)"
        // Two hexadecimal digits between percent signs are URL encoding, not a variable.
        + "|%(?![0-9A-Fa-f]{2}%)(?<windows>[A-Za-z_][^%;/\\\\=&?#@\\s]*)%"
        + "|(?<![A-Za-z0-9])__(?<underscore>[A-Za-z0-9](?:[A-Za-z0-9_.-]*?[A-Za-z0-9])??)__(?![A-Za-z0-9])"
        + "|<(?<angle>[A-Za-z][^<>=\"]*)>",
        RegexOptions.CultureInvariant,
        matchTimeoutMilliseconds: 1000)]
    private static partial Regex Pattern();

    [GeneratedRegex("^[\\p{L}\\p{Nd}_.:-]+\\z", RegexOptions.CultureInvariant)]
    private static partial Regex PlainName();

    [GeneratedRegex("[\\p{L}\\p{Nd}]{20,}", RegexOptions.CultureInvariant)]
    private static partial Regex LongRun();

    [GeneratedRegex("olref[0-9]+z", RegexOptions.CultureInvariant)]
    private static partial Regex TokenPattern();

    public static bool ContainsToken(string text) => TokenPattern().IsMatch(text);

    /// <summary>Null if the value holds no reference.</summary>
    public static ReferencedText? Detect(string value)
    {
        var matches = Pattern().Matches(value);
        if (matches.Count == 0)
        {
            return null;
        }

        var text = new StringBuilder();
        var references = new List<DetectedReference>();
        var position = 0;
        foreach (var match in matches.Take(MaxReferences))
        {
            text.Append(value, position, match.Index - position);
            position = match.Index + match.Length;

            var index = references.Count;
            var token = IsPort(value, match.Index, position)
                ? (FirstPortToken + index).ToString(CultureInfo.InvariantCulture)
                : string.Create(CultureInfo.InvariantCulture, $"olref{index}z");
            text.Append(token);
            references.Add(Describe(match, token));
        }

        text.Append(value, position, value.Length - position);
        return new ReferencedText(text.ToString(), references);
    }

    /// <summary>Follows <c>host:</c> and ends where a port would.</summary>
    private static bool IsPort(string value, int start, int end) =>
        start > 1
        && value[start - 1] == ':'
        && (char.IsLetterOrDigit(value[start - 2]) || value[start - 2] is ']' or '}' or ')' or '%' or '_' or '#' or '>')
        && (end == value.Length || value[end] is '/' or '?' or '#' or ';' or ',');

    private static DetectedReference Describe(Match match, string token)
    {
        if (match.Groups["vault"].Success)
        {
            return new DetectedReference(token, "secret_store", KeyVaultName, "{", "}");
        }

        if (match.Groups["angle"].Success)
        {
            return new DetectedReference(token, "placeholder", null, "<", ">");
        }

        if (match.Groups["shell"] is { Success: true } shell)
        {
            // Anything after the name is a default or an error message.
            var end = shell.Value.AsSpan().IndexOfAny(_afterShellName);
            var name = end < 0 ? shell.Value : shell.Value[..end];
            return new DetectedReference(token, "environment_variable", Allowed(name), "${", "}");
        }

        var (group, type, open, close) =
            match.Groups["octo"].Success ? ("octo", "placeholder", "#{", "}#")
            : match.Groups["mustache"].Success ? ("mustache", "placeholder", "{{", "}}")
            : match.Groups["msbuild"].Success ? ("msbuild", "environment_variable", "$(", ")")
            : match.Groups["windows"].Success ? ("windows", "environment_variable", "%", "%")
            : ("underscore", "placeholder", "__", "__");
        return new DetectedReference(token, type, Allowed(WithoutDefault(match.Groups[group].Value)), open, close);
    }

    private static string WithoutDefault(string inner)
    {
        var end = inner.IndexOf('|', StringComparison.Ordinal);
        foreach (var marker in (ReadOnlySpan<string>)[":-", ":="])
        {
            var found = inner.IndexOf(marker, StringComparison.Ordinal);
            if (found >= 0 && (end < 0 || found < end))
            {
                end = found;
            }
        }

        return (end < 0 ? inner : inner[..end]).Trim();
    }

    /// <summary>The name if it is plainly a name, and not something that could be a secret (FR-012a).</summary>
    private static string? Allowed(string name) =>
        name.Length is > 0 and <= MaxNameLength
        && PlainName().IsMatch(name)
        && !LongRun().Matches(name).Any(run => run.Length >= LongRunLength && Masking.TokenRules.HasLettersAndDigits(run.Value))
            ? name
            : null;
}
