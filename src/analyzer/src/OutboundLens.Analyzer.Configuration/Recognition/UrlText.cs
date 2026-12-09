using System.Text.RegularExpressions;

namespace OutboundLens.Analyzer.Configuration.Recognition;

/// <summary>
/// A <c>scheme://</c> address split into its parts. Parsed by hand because these addresses may list several
/// hosts, and strictly: anything that might put part of a password somewhere visible is rejected.
/// </summary>
internal sealed partial record UrlText(
    string Scheme,
    bool HasUserInfo,
    IReadOnlyList<HostText> Hosts,
    string Path,
    bool HasQuery,
    bool HasFragment)
{
    [GeneratedRegex("^(?<scheme>[A-Za-z][A-Za-z0-9+.-]*)://", RegexOptions.CultureInvariant)]
    private static partial Regex SchemePattern();

    /// <summary>The scheme of a value that starts with <c>scheme://</c>, or null.</summary>
    public static string? SchemeOf(string text) =>
        SchemePattern().Match(text) is { Success: true } match ? match.Groups["scheme"].Value : null;

    public static bool TryParse(string text, out UrlText url)
    {
        url = null!;
        if (SchemeOf(text) is not { } scheme)
        {
            return false;
        }

        var rest = text[(scheme.Length + 3)..];
        var end = rest.AsSpan().IndexOfAny('/', '?', '#');
        var authority = end < 0 ? rest : rest[..end];
        var tail = end < 0 ? string.Empty : rest[end..];
        var at = authority.LastIndexOf('@');
        if (at >= 0 && authority.AsSpan(0, at).ContainsAny(" \t\r\n"))
        {
            return false;
        }

        // "user:pass/word@host" splits at the slash, leaving the user name looking like a host.
        if (at < 0 && authority.Contains(':', StringComparison.Ordinal) && tail.Contains('@', StringComparison.Ordinal))
        {
            return false;
        }

        var hosts = new List<HostText>();
        foreach (var part in authority[(at + 1)..].Split(','))
        {
            if (!TryParseHost(part, out var host))
            {
                return false;
            }

            hosts.Add(host);
        }

        var fragment = tail.IndexOf('#', StringComparison.Ordinal);
        var beforeFragment = fragment < 0 ? tail : tail[..fragment];
        var query = beforeFragment.IndexOf('?', StringComparison.Ordinal);
        url = new UrlText(
            scheme,
            at >= 0,
            hosts,
            query < 0 ? beforeFragment : beforeFragment[..query],
            query >= 0,
            fragment >= 0);
        return true;
    }

    /// <summary>As <see cref="HostText.TryParse"/>, also accepting international domain names.</summary>
    private static bool TryParseHost(string text, out HostText host)
    {
        if (HostText.TryParse(text, out host))
        {
            return true;
        }

        if (text.All(char.IsAscii) || Uri.CheckHostName(text) == UriHostNameType.Unknown)
        {
            return false;
        }

        host = new HostText(text, null);
        return true;
    }
}
