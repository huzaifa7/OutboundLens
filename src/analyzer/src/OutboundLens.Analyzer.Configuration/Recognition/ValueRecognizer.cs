using System.Text.RegularExpressions;
using OutboundLens.Analyzer.Configuration.Parsing;

namespace OutboundLens.Analyzer.Configuration.Recognition;

/// <summary>Discovery rules section 4: which external destinations a value names. The first match wins.</summary>
internal static partial class ValueRecognizer
{
    private const int MaxValueLength = 8192;

    private static readonly HashSet<string> _webSchemes = new(StringComparer.OrdinalIgnoreCase) { "http", "https", "ws", "wss" };

    private static readonly HashSet<string> _storageSchemes = new(StringComparer.OrdinalIgnoreCase)
    {
        "s3", "gs", "abfs", "abfss", "wasb", "wasbs",
    };

    private static readonly HashSet<string> _serviceSchemes = new(StringComparer.OrdinalIgnoreCase)
    {
        "amqp", "amqps", "kafka", "mqtt", "mqtts", "nats", "redis", "rediss", "mongodb", "mongodb+srv", "postgres",
        "postgresql", "mysql", "sqlserver", "ftp", "ftps", "sftp", "smtp", "smtps", "ldap", "ldaps", "tcp", "net.tcp",
    };

    private static readonly string[] _storageHostSuffixes =
    [
        ".blob.core.windows.net", ".queue.core.windows.net", ".table.core.windows.net", ".file.core.windows.net",
    ];

    private static readonly string[] _databaseFileExtensions = [".db", ".db3", ".sqlite", ".sqlite3", ".mdf", ".mdb", ".accdb", ".sdf"];

    private static readonly HashSet<string> _cacheOptions = new(StringComparer.OrdinalIgnoreCase) { "password", "ssl", "abortConnect" };

    [GeneratedRegex("^(?<scheme>[A-Za-z][A-Za-z0-9+.-]*)://", RegexOptions.CultureInvariant)]
    private static partial Regex SchemePattern();

    [GeneratedRegex("^([A-Za-z]:[\\\\/]|/|\\.{1,2}/|\\.\\.\\\\|~|file:)", RegexOptions.IgnoreCase | RegexOptions.CultureInvariant)]
    private static partial Regex FilePathPattern();

    public static IReadOnlyList<RecognizedEndpoint> Recognize(ConfigEntry entry)
    {
        var value = entry.Value.Trim();
        if (value.Length is 0 or > MaxValueLength || KeyRules.IsNeverReported(entry))
        {
            return [];
        }

        var endpointKey = KeyRules.IsEndpointKey(entry.KeySegments);

        if (ReadConnectionString(value) is { } connection)
        {
            return connection;
        }

        if (FilePathPattern().IsMatch(value))
        {
            return [];
        }

        if (endpointKey && ReadCacheConnectionString(value) is { } cache)
        {
            return cache;
        }

        if (value.StartsWith(@"\\", StringComparison.Ordinal))
        {
            return IsShare(value) ? [Confirmed("storage_endpoint", false, value)] : [];
        }

        if (SchemePattern().IsMatch(value))
        {
            return ReadUris(value, endpointKey);
        }

        if (KeyRules.IsBrokerKey(entry.KeySegments) && ReadHostList(value, "broker_address", h => h.Port is not null) is { } brokers)
        {
            return brokers;
        }

        if (endpointKey)
        {
            var hostNameKey = KeyRules.IsHostNameKey(entry.KeySegments);
            return ReadHostList(value, "host_port", h => IsHost(h, hostNameKey)) ?? [];
        }

        return [];
    }

    private static RecognizedEndpoint Confirmed(string kind, bool isLocal, string value) => new(kind, "confirmed", isLocal, value);

    /// <summary>Null if the value is not a connection string; empty if it is one with only a local file.</summary>
    private static List<RecognizedEndpoint>? ReadConnectionString(string value)
    {
        var servers = ConnectionStringText.Split(value)
            .Where(p => p.Value is not null && ConnectionStringText.IsServerName(p.Name))
            .ToList();
        if (servers.Count == 0)
        {
            return null;
        }

        var server = servers.Select(p => p.Value!).FirstOrDefault(v => v.Length > 0);
        if (server is null || IsFileDataSource(server))
        {
            return [];
        }

        return [Confirmed("connection_string", IsLocalServer(server), value)];
    }

    private static bool IsFileDataSource(string server) =>
        server.Equals(":memory:", StringComparison.OrdinalIgnoreCase)
        || server.StartsWith("|DataDirectory|", StringComparison.OrdinalIgnoreCase)
        || FilePathPattern().IsMatch(server)
        || _databaseFileExtensions.Any(e => server.EndsWith(e, StringComparison.OrdinalIgnoreCase));

    /// <summary>The host of a data source such as <c>tcp:host,1433</c>, <c>.\INSTANCE</c> or a URL.</summary>
    private static bool IsLocalServer(string server)
    {
        if (server.StartsWith("(localdb)", StringComparison.OrdinalIgnoreCase))
        {
            return true;
        }

        if (SchemePattern().IsMatch(server))
        {
            return Uri.TryCreate(server, UriKind.Absolute, out var uri) && HostText.IsLocalName(uri.Host);
        }

        var text = server.StartsWith("tcp:", StringComparison.OrdinalIgnoreCase) ? server[4..] : server;
        var host = text.Split(',', '\\')[0].Trim();
        return HostText.IsLocalName(HostText.TryParse(host, out var parsed) ? parsed.Host : host);
    }

    /// <summary><c>host:port,host,name=value,…</c>: one finding per host entry. Null if the value is not of this form.</summary>
    private static List<RecognizedEndpoint>? ReadCacheConnectionString(string value)
    {
        var parts = value.Split(',', StringSplitOptions.TrimEntries);
        var entries = parts.TakeWhile(p => !p.Contains('=', StringComparison.Ordinal)).ToList();
        var options = parts.Skip(entries.Count).ToList();
        if (entries.Count == 0 || options.Count == 0 || !options.All(o => o.Contains('=', StringComparison.Ordinal)))
        {
            return null;
        }

        var hosts = new List<HostText>();
        foreach (var entry in entries)
        {
            if (!HostText.TryParse(entry, out var host))
            {
                return null;
            }

            hosts.Add(host);
        }

        if (hosts.All(h => h.Port is null) && !options.Any(o => _cacheOptions.Contains(o.Split('=')[0].Trim())))
        {
            return null;
        }

        var suffix = "," + string.Join(',', options);
        return [.. entries.Zip(hosts, (text, host) => Confirmed("connection_string", host.IsLocal, text + suffix))];
    }

    /// <summary>A UNC path with a real server name, not a device path.</summary>
    private static bool IsShare(string value)
    {
        var parts = value[2..].Split('\\');
        return parts.Length >= 2 && parts[0].Length > 0 && parts[0] is not ("." or "?") && parts[1].Length > 0;
    }

    private static List<RecognizedEndpoint> ReadUris(string value, bool endpointKey)
    {
        var parts = value.Split([',', ';'], StringSplitOptions.TrimEntries | StringSplitOptions.RemoveEmptyEntries);
        if (parts.Length > 1 && parts.All(p => SchemePattern().Match(p) is { Success: true } m && _webSchemes.Contains(m.Groups["scheme"].Value)))
        {
            return [.. parts.SelectMany(p => ReadUri(p, endpointKey))];
        }

        return ReadUri(value, endpointKey);
    }

    private static List<RecognizedEndpoint> ReadUri(string value, bool endpointKey)
    {
        var match = SchemePattern().Match(value);
        var scheme = match.Groups["scheme"].Value;
        var rest = value[match.Length..];

        if (_webSchemes.Contains(scheme))
        {
            if (!Uri.TryCreate(value, UriKind.Absolute, out var uri) || uri.Host.Length == 0)
            {
                return [];
            }

            var isLocal = HostText.IsLocalName(uri.Host);
            if (scheme.StartsWith("http", StringComparison.OrdinalIgnoreCase)
                && _storageHostSuffixes.Any(s => uri.Host.EndsWith(s, StringComparison.OrdinalIgnoreCase)))
            {
                return [Confirmed("storage_endpoint", isLocal, value)];
            }

            return [new RecognizedEndpoint("web_address", endpointKey ? "confirmed" : "inferred", isLocal, value)];
        }

        if (_storageSchemes.Contains(scheme))
        {
            return rest.Length > 0 && rest[0] != '/' ? [Confirmed("storage_endpoint", false, value)] : [];
        }

        if (!_serviceSchemes.Contains(scheme))
        {
            return [];
        }

        // Parsed by hand: these addresses may list several hosts, which Uri rejects.
        var end = rest.AsSpan().IndexOfAny('/', '?', '#');
        var authority = end < 0 ? rest : rest[..end];
        var hosts = authority[(authority.LastIndexOf('@') + 1)..].Split(',', StringSplitOptions.RemoveEmptyEntries);
        if (hosts.Length == 0)
        {
            return [];
        }

        var allLocal = hosts.All(h => HostText.TryParse(h, out var parsed) && parsed.IsLocal);
        return [Confirmed("service_uri", allLocal, value)];
    }

    private static bool IsHost(HostText host, bool hostNameKey)
    {
        var hasLetter = host.Host.Any(char.IsLetter);
        if (host.Port is not null)
        {
            return hasLetter || host.IsIpAddress;
        }

        if (host.IsIpAddress || host.IsDottedName || host.Host.Equals("localhost", StringComparison.OrdinalIgnoreCase))
        {
            return true;
        }

        return hostNameKey && hasLetter && !host.Host.Contains('.', StringComparison.Ordinal) && !bool.TryParse(host.Host, out _);
    }

    /// <summary>One finding per comma-separated entry, or null unless every entry qualifies.</summary>
    private static List<RecognizedEndpoint>? ReadHostList(string value, string kind, Func<HostText, bool> qualifies)
    {
        var found = new List<RecognizedEndpoint>();
        foreach (var part in value.Split(',', StringSplitOptions.TrimEntries))
        {
            if (!HostText.TryParse(part, out var host) || !qualifies(host))
            {
                return null;
            }

            found.Add(Confirmed(kind, host.IsLocal, part));
        }

        return found;
    }
}
