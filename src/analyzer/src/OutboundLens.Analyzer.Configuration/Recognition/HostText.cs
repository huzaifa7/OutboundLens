using System.Globalization;
using System.Net;
using System.Text.RegularExpressions;

namespace OutboundLens.Analyzer.Configuration.Recognition;

/// <summary>A host with an optional port, as written. Nothing here looks a name up.</summary>
internal readonly partial record struct HostText(string Host, int? Port)
{
    [GeneratedRegex(
        "^(?<host>\\[[0-9A-Fa-f:.]+\\]|[A-Za-z0-9_]([A-Za-z0-9_-]*[A-Za-z0-9_])?(\\.[A-Za-z0-9_]([A-Za-z0-9_-]*[A-Za-z0-9_])?)*\\.?)(:(?<port>[0-9]{1,5}))?\\z",
        RegexOptions.CultureInvariant)]
    private static partial Regex Pattern();

    /// <summary>Parses <c>host</c>, <c>host:port</c>, <c>[ipv6]:port</c> or a bare IPv6 address.</summary>
    public static bool TryParse(string text, out HostText result)
    {
        result = default;
        if (text.AsSpan().Count(':') >= 2 && text[0] != '[')
        {
            if (!IPAddress.TryParse(text, out _))
            {
                return false;
            }

            result = new HostText(text, null);
            return true;
        }

        var match = Pattern().Match(text);
        if (!match.Success)
        {
            return false;
        }

        int? port = null;
        if (match.Groups["port"].Success)
        {
            port = int.Parse(match.Groups["port"].Value, CultureInfo.InvariantCulture);
            if (port is 0 or > 65535)
            {
                return false;
            }
        }

        result = new HostText(match.Groups["host"].Value, port);
        return true;
    }

    public bool IsIpAddress => IsIpV4(Host) || Host.Contains(':', StringComparison.Ordinal);

    /// <summary>A dotted name whose last label starts with a letter, so version numbers do not count.</summary>
    public bool IsDottedName
    {
        get
        {
            var name = Host.TrimEnd('.');
            var lastDot = name.LastIndexOf('.');
            return lastDot > 0 && char.IsLetter(name[lastDot + 1]);
        }
    }

    public bool IsLocal => IsLocalName(Host);

    /// <summary>Discovery rules section 4, "Local".</summary>
    public static bool IsLocalName(string host)
    {
        var name = host.Trim('[', ']').TrimEnd('.');
        if (host == "."
            || name.Equals("localhost", StringComparison.OrdinalIgnoreCase)
            || name.EndsWith(".localhost", StringComparison.OrdinalIgnoreCase)
            || name.Equals("(local)", StringComparison.OrdinalIgnoreCase)
            || name.Equals("host.docker.internal", StringComparison.OrdinalIgnoreCase)
            || host.StartsWith("(localdb)", StringComparison.OrdinalIgnoreCase)
            || name == "::1")
        {
            return true;
        }

        return IsIpV4(name) && name.StartsWith("127.", StringComparison.Ordinal);
    }

    /// <summary>Exactly four decimal parts, each at most 255.</summary>
    private static bool IsIpV4(string text)
    {
        var parts = text.Split('.');
        return parts.Length == 4 && parts.All(p => byte.TryParse(p, NumberStyles.None, CultureInfo.InvariantCulture, out _));
    }
}
