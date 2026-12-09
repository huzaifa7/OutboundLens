using OutboundLens.Analyzer.Configuration.Parsing;

namespace OutboundLens.Analyzer.Configuration.Recognition;

/// <summary>Discovery rules section 3: what a key says about its value.</summary>
internal static class KeyRules
{
    private static readonly string[] _endpointSuffixes =
    [
        "Url", "Uri", "Endpoint", "BaseAddress", "Address", "Host", "HostName", "Server", "Broker", "Brokers",
        "BootstrapServers", "ConnectionString",
    ];

    private static readonly string[] _brokerSuffixes = ["Broker", "Brokers", "BootstrapServers"];

    private static readonly string[] _hostNameSuffixes = ["Host", "HostName", "Server"];

    private static readonly HashSet<string> _inboundNames = new(StringComparer.OrdinalIgnoreCase)
    {
        "Urls", "ApplicationUrl", "AllowedHosts", "AllowedOrigins", "Origins",
    };

    /// <summary>The key says its value is a destination.</summary>
    public static bool IsEndpointKey(IReadOnlyList<string> segments) =>
        EndsWithAny(Name(segments), _endpointSuffixes) || IsInConnectionStringSection(segments);

    /// <summary>The key says its value is a list of message brokers.</summary>
    public static bool IsBrokerKey(IReadOnlyList<string> segments) => EndsWithAny(Name(segments), _brokerSuffixes);

    /// <summary>Under these keys even a single word without a port is a host name.</summary>
    public static bool IsHostNameKey(IReadOnlyList<string> segments) => EndsWithAny(Name(segments), _hostNameSuffixes);

    /// <summary>Inbound settings (what the application listens on or accepts) and file metadata.</summary>
    public static bool IsNeverReported(ConfigEntry entry)
    {
        var segments = entry.KeySegments;
        if (_inboundNames.Contains(Name(segments))
            || segments.Any(s => s.Equals("Kestrel", StringComparison.OrdinalIgnoreCase)
                || s.Contains("Cors", StringComparison.OrdinalIgnoreCase)
                || s.Equals("$schema", StringComparison.OrdinalIgnoreCase)))
        {
            return true;
        }

        return entry.KeySeparator == '/' && segments.Any(IsXmlMetadata);
    }

    private static bool IsXmlMetadata(string segment) =>
        segment.Equals("xmlns", StringComparison.OrdinalIgnoreCase)
        || segment.StartsWith("xmlns:", StringComparison.OrdinalIgnoreCase)
        || segment.StartsWith("xsi:", StringComparison.OrdinalIgnoreCase)
        || segment.Equals("runtime", StringComparison.OrdinalIgnoreCase)
        || segment.Equals("configSections", StringComparison.OrdinalIgnoreCase);

    private static bool IsInConnectionStringSection(IReadOnlyList<string> segments) =>
        segments.SkipLast(1).Any(s => s.Equals("ConnectionStrings", StringComparison.OrdinalIgnoreCase));

    /// <summary>The last segment that is not an array index, or an empty string.</summary>
    private static string Name(IReadOnlyList<string> segments) =>
        segments.LastOrDefault(s => s.Length == 0 || !s.All(char.IsAsciiDigit)) ?? string.Empty;

    private static bool EndsWithAny(string name, string[] suffixes) =>
        suffixes.Any(suffix => name.EndsWith(suffix, StringComparison.OrdinalIgnoreCase));
}
