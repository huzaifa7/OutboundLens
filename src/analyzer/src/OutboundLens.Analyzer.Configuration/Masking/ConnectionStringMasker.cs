using System.Text.RegularExpressions;
using OutboundLens.Analyzer.Configuration.Recognition;

namespace OutboundLens.Analyzer.Configuration.Masking;

/// <summary>
/// Masks connection strings by an allow-list, so a credential field nobody has heard of is masked by
/// default. Returns null whenever the string cannot be parsed confidently.
/// </summary>
internal static partial class ConnectionStringMasker
{
    private static readonly HashSet<string> _addressNames = new(StringComparer.OrdinalIgnoreCase)
    {
        "Server", "Data Source", "Addr", "Address", "Network Address", "Host", "Endpoint", "AccountEndpoint", "BlobEndpoint",
    };

    private static readonly string[] _resourceNames = ["Database", "Initial Catalog", "EntityPath"];

    [GeneratedRegex("^[A-Za-z][A-Za-z0-9 _.-]{0,63}\\z", RegexOptions.CultureInvariant)]
    private static partial Regex FieldName();

    [GeneratedRegex("^[A-Za-z][A-Za-z0-9_.-]{0,63}\\z", RegexOptions.CultureInvariant)]
    private static partial Regex OptionName();

    public static MaskedText? Mask(string text)
    {
        var names = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
        var shown = new List<string>();
        string? server = null;
        string? account = null;
        var resources = new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase);

        foreach (var part in ConnectionStringText.Split(text))
        {
            if (part.Value is null || !part.IsClosed || !FieldName().IsMatch(part.Name)
                || TokenRules.IsTokenLike(part.Name) || !names.Add(part.Name))
            {
                return null;
            }

            string value;
            if (_addressNames.Contains(part.Name))
            {
                var address = AddressMasker.ServerField(part.Value);
                value = address.Value;
                server ??= address.Label;
            }
            else if (part.Name.Equals("Port", StringComparison.OrdinalIgnoreCase))
            {
                value = part.Value.All(char.IsAsciiDigit) ? part.Value : TokenRules.Mask;
            }
            else if (part.Name.Equals("AccountName", StringComparison.OrdinalIgnoreCase))
            {
                value = account = PlainName(part.Value);
            }
            else if (_resourceNames.Contains(part.Name, StringComparer.OrdinalIgnoreCase))
            {
                value = resources[part.Name] = PlainName(part.Value);
            }
            else
            {
                value = TokenRules.Mask;
            }

            shown.Add($"{part.Name}={Quote(value)}");
        }

        var resource = _resourceNames.Select(resources.GetValueOrDefault).FirstOrDefault(r => r is not null);
        return new MaskedText(string.Join(';', shown), LabelBuilder.Build(server ?? account, resource));
    }

    /// <summary>One entry of a cache connection string followed by its options: every option value is masked.</summary>
    public static MaskedText? MaskCache(string text)
    {
        var parts = text.Split(',', StringSplitOptions.TrimEntries);
        if (!HostEntryText.TryParse(parts[0], out var entry) || entry.HasUserInfo || entry.HasTail)
        {
            return null;
        }

        var host = AddressMasker.Host(entry);
        var names = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
        var shown = new List<string> { host.Value };
        foreach (var option in parts.Skip(1))
        {
            var equals = option.IndexOf('=', StringComparison.Ordinal);
            var name = equals < 0 ? string.Empty : option[..equals].Trim();
            if (!OptionName().IsMatch(name) || TokenRules.IsTokenLike(name) || !names.Add(name))
            {
                return null;
            }

            shown.Add($"{name}={TokenRules.Mask}");
        }

        return new MaskedText(string.Join(',', shown), host.Label);
    }

    /// <summary>A database, queue or account name, which never looks like an address or credentials.</summary>
    private static string PlainName(string value) =>
        value.Contains('@', StringComparison.Ordinal) || value.Contains("://", StringComparison.Ordinal) ? TokenRules.Mask : value;

    private static string Quote(string value) => value.Contains(';', StringComparison.Ordinal) ? $"'{value}'" : value;
}
