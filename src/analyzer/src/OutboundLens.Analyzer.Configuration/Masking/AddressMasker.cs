using System.Globalization;
using System.Text;
using System.Text.RegularExpressions;
using OutboundLens.Analyzer.Configuration.Recognition;

namespace OutboundLens.Analyzer.Configuration.Masking;

/// <summary>Masks URLs, service addresses, hosts and network shares (discovery rules section 6).</summary>
internal static partial class AddressMasker
{
    private const string UserInfoMask = TokenRules.Mask + "@";

    [GeneratedRegex("[\\p{L}\\p{Nd}_-]{32,}", RegexOptions.CultureInvariant)]
    private static partial Regex LongRun();

    /// <summary>What may appear in the server field of a connection string, such as <c>tcp:host\INSTANCE</c>.</summary>
    [GeneratedRegex("^[\\p{L}\\p{Nd}_.\\\\:()\\[\\] $-]*\\z", RegexOptions.CultureInvariant)]
    private static partial Regex ServerCharacters();

    /// <param name="url">The parsed address.</param>
    /// <param name="keyPath">The raw key path, which says whether this is a webhook.</param>
    /// <param name="labelResource">Whether the first path segment names a database, queue, bucket or container.</param>
    public static MaskedText Url(UrlText url, string keyPath, bool labelResource)
    {
        var hosts = string.Join(',', url.Hosts.Select(HostAndPort));
        var wholePath = IsWebhook(keyPath) || url.Hosts.Any(h => IsWebhook(h.Host));
        var (path, resource) = wholePath ? (url.Path.Length > 1 ? "/" + TokenRules.Mask : url.Path, null) : Path(url.Path);

        var value = new StringBuilder(url.Scheme).Append("://");
        if (url.HasUserInfo)
        {
            value.Append(UserInfoMask);
        }

        value.Append(hosts).Append(path);
        if (url.HasQuery)
        {
            value.Append('?').Append(TokenRules.Mask);
        }

        if (url.HasFragment)
        {
            value.Append('#').Append(TokenRules.Mask);
        }

        return new MaskedText(value.ToString(), LabelBuilder.Build(hosts, labelResource ? resource : null));
    }

    public static MaskedText Host(HostEntryText entry)
    {
        var host = HostAndPort(entry.Host);
        var value = (entry.HasUserInfo ? UserInfoMask : string.Empty) + host + (entry.HasTail ? TokenRules.Mask : string.Empty);
        return new MaskedText(value, LabelBuilder.Build(host));
    }

    /// <summary>Keeps the server and share name; null if the text is not a share.</summary>
    public static MaskedText? Share(string text)
    {
        if (!text.StartsWith(@"\\", StringComparison.Ordinal))
        {
            return null;
        }

        var parts = text[2..].Split('\\');
        if (parts.Length < 2 || parts[0].Length == 0 || parts[1].Length == 0)
        {
            return null;
        }

        var at = parts[0].LastIndexOf('@');
        var server = MaskLongHostParts(parts[0][(at + 1)..]);
        var share = $@"\\{server}\{parts[1]}";
        var rest = parts.Skip(2).Any(p => p.Length > 0) ? @"\" + TokenRules.Mask : parts.Length > 2 ? @"\" : string.Empty;
        var user = at >= 0 ? UserInfoMask : string.Empty;
        return new MaskedText($@"\\{user}{server}\{parts[1]}{rest}", LabelBuilder.Build(share));
    }

    /// <summary>
    /// The server field of a connection string: a URL, or a comma-separated list of hosts and ports, possibly
    /// with a protocol prefix or instance name. Credentials before <c>@</c> are masked.
    /// </summary>
    public static MaskedText ServerField(string text)
    {
        var unknown = new MaskedText(TokenRules.Mask, null);
        if (text.Contains("://", StringComparison.Ordinal))
        {
            return UrlText.TryParse(text, out var url) ? Url(url, string.Empty, labelResource: false) : unknown;
        }

        var items = text.Split(',');
        var hasUserInfo = items.Any(i => i.Contains('@', StringComparison.Ordinal));
        var shown = new List<string>();
        var named = new List<string>();
        foreach (var item in items)
        {
            var at = item.LastIndexOf('@');

            // Next to credentials, a part with no "@" could be a piece of a password containing a comma.
            if (hasUserInfo && at < 0 && !(HostText.TryParse(item.Trim(), out var host) && (host.IsDottedName || host.IsIpAddress)))
            {
                return unknown;
            }

            var server = item[(at + 1)..];
            var slash = server.IndexOf('/', StringComparison.Ordinal);
            var head = slash < 0 ? server : server[..slash];
            if (!ServerCharacters().IsMatch(head))
            {
                return unknown;
            }

            var masked = MaskLongHostParts(head);
            shown.Add((at >= 0 ? UserInfoMask : string.Empty) + masked + (slash < 0 ? string.Empty : TokenRules.Mask));
            named.Add(masked);
        }

        var label = string.Join(',', named);
        if (label.StartsWith("tcp:", StringComparison.OrdinalIgnoreCase))
        {
            label = label[4..];
        }

        return new MaskedText(string.Join(',', shown), LabelBuilder.Build(label));
    }

    /// <summary>A part of a host name with 32 or more characters mixing letters and digits is masked.</summary>
    private static string MaskLongHostParts(string host) =>
        LongRun().Replace(host, m => TokenRules.HasLettersAndDigits(m.Value) ? TokenRules.Mask : m.Value);

    private static string HostAndPort(HostText host) =>
        host.Port is { } port
            ? string.Create(CultureInfo.InvariantCulture, $"{MaskLongHostParts(host.Host)}:{port}")
            : MaskLongHostParts(host.Host);

    private static bool IsWebhook(string text) =>
        text.Contains("webhook", StringComparison.OrdinalIgnoreCase) || text.Contains("hooks", StringComparison.OrdinalIgnoreCase);

    /// <summary>
    /// Masks token-like segments, and everything after a segment that names a webhook. Also returns the first
    /// segment if it is shown.
    /// </summary>
    private static (string Path, string? Resource) Path(string path)
    {
        var segments = path.Split('/');
        var shown = new List<string>();
        for (var i = 0; i < segments.Length; i++)
        {
            shown.Add(TokenRules.IsTokenLike(segments[i]) ? TokenRules.Mask : segments[i]);
            if (IsWebhook(segments[i]) && segments.Skip(i + 1).Any(s => s.Length > 0))
            {
                shown.Add(TokenRules.Mask);
                break;
            }
        }

        var first = shown.FirstOrDefault(s => s.Length > 0);
        return (string.Join('/', shown), first == TokenRules.Mask ? null : first);
    }
}
