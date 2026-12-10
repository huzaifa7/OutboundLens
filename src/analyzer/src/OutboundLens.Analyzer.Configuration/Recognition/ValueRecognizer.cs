using System.Text.RegularExpressions;
using OutboundLens.Analyzer.Configuration.Masking;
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

    [GeneratedRegex("^([A-Za-z]:[\\\\/]|/|\\.{1,2}/|\\.\\.\\\\|~|file:)", RegexOptions.IgnoreCase | RegexOptions.CultureInvariant)]
    private static partial Regex FilePathPattern();

    public static IReadOnlyList<RecognizedEndpoint> Recognize(ConfigEntry entry)
    {
        var value = entry.Value.Trim();
        if (value.Length == 0 || KeyRules.IsNeverReported(entry))
        {
            return [];
        }

        var endpointKey = KeyRules.IsEndpointKey(entry.KeySegments);

        if (value.Length > MaxValueLength)
        {
            return endpointKey || BeginsLikeAddress(value) ? [Unparsed(value)] : [];
        }

        return ReferenceDetector.Detect(value) is { } referenced
            ? ReadReferenced(entry, referenced, endpointKey)
            : ReadLiteral(entry, value, endpointKey);
    }

    /// <summary>
    /// A value with references is recognised like any other, with a token in place of each one. It is
    /// unresolved if a reference is where the destination goes (FR-012).
    /// </summary>
    private static IReadOnlyList<RecognizedEndpoint> ReadReferenced(ConfigEntry entry, ReferencedText referenced, bool endpointKey)
    {
        if (referenced.IsOneReference)
        {
            return endpointKey ? [Unresolved(referenced)] : [];
        }

        var endpoints = ReadLiteral(entry, referenced.Text, endpointKey);
        if (endpoints.Count == 0)
        {
            return endpointKey && referenced.StartsWithReference ? [Unresolved(referenced)] : [];
        }

        return [.. endpoints.Select(endpoint =>
        {
            var own = referenced.References.Where(r => endpoint.Value.Contains(r.Token, StringComparison.Ordinal)).ToList();
            if (own.Count == 0)
            {
                return endpoint;
            }

            return IsDestinationReferenced(endpoint)
                ? endpoint with { Status = "unresolved", IsLocal = false, References = own }
                : endpoint with { References = own };
        })];
    }

    private static RecognizedEndpoint Unresolved(ReferencedText referenced) =>
        new("unknown", "unresolved", false, referenced.Text, EndpointForm.Reference, referenced.References);

    /// <summary>Whether the host or data source is, or includes, a reference.</summary>
    private static bool IsDestinationReferenced(RecognizedEndpoint endpoint)
    {
        var value = endpoint.Value;
        return endpoint.Form switch
        {
            EndpointForm.Url => IsHostReferenced(value),
            EndpointForm.Host => HostEntryText.TryParse(value, out var entry) && ReferenceDetector.ContainsToken(entry.Host.Host),
            EndpointForm.CacheConnectionString => ReferenceDetector.ContainsToken(value.Split(',')[0]),
            EndpointForm.Share => ReferenceDetector.ContainsToken(value[2..].Split('\\')[0]),
            EndpointForm.ConnectionString => ConnectionStringText.Split(value)
                .Where(p => p.Value is not null && ConnectionStringText.IsServerName(p.Name))
                .Any(p => UrlText.SchemeOf(p.Value!) is null ? ReferenceDetector.ContainsToken(p.Value!) : IsHostReferenced(p.Value!)),
            _ => false,
        };
    }

    private static bool IsHostReferenced(string url) =>
        UrlText.TryParse(url, out var parsed) && parsed.Hosts.Any(h => ReferenceDetector.ContainsToken(h.Host));

    private static List<RecognizedEndpoint> ReadLiteral(ConfigEntry entry, string value, bool endpointKey)
    {
        if (ReadConnectionString(value, endpointKey) is { } connection)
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
            return IsShare(value) ? [Confirmed("storage_endpoint", false, value, EndpointForm.Share)] : [];
        }

        if (UrlText.SchemeOf(value) is not null)
        {
            return ReadUris(value, endpointKey);
        }

        if (KeyRules.IsBrokerKey(entry.KeySegments) && ReadHostList(value, "broker_address", h => h.Port is not null) is { } brokers)
        {
            return brokers;
        }

        if (!endpointKey)
        {
            return [];
        }

        var hostNameKey = KeyRules.IsHostNameKey(entry.KeySegments);
        if (ReadHostList(value, "host_port", h => IsHost(h, hostNameKey)) is { } hosts)
        {
            return hosts;
        }

        // Something with credentials in it that does not parse as an address.
        return value.Contains('@', StringComparison.Ordinal) ? [Unparsed(value)] : [];
    }

    private static RecognizedEndpoint Confirmed(string kind, bool isLocal, string value, EndpointForm form) =>
        new(kind, "confirmed", isLocal, value, form);

    private static RecognizedEndpoint Unparsed(string value) => new("unknown", "inferred", false, value, EndpointForm.Unparsed);

    /// <summary>Starts with <c>scheme://</c>, <c>\\</c> or a server field name followed by <c>=</c>.</summary>
    private static bool BeginsLikeAddress(string value)
    {
        if (UrlText.SchemeOf(value) is not null || value.StartsWith(@"\\", StringComparison.Ordinal))
        {
            return true;
        }

        var equals = value.IndexOf('=', StringComparison.Ordinal);
        return equals > 0 && ConnectionStringText.IsServerName(value[..equals].Trim());
    }

    /// <summary>Null if the value is not a connection string; empty if it is one that is not to be reported.</summary>
    private static List<RecognizedEndpoint>? ReadConnectionString(string value, bool endpointKey)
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

        // One that cannot be parsed is listed only if the key or its beginning says it is an address.
        if (!endpointKey && !BeginsLikeAddress(value) && ConnectionStringMasker.Mask(value) is null)
        {
            return [];
        }

        return [Confirmed("connection_string", IsLocalServer(server), value, EndpointForm.ConnectionString)];
    }

    /// <summary>Whether the value is a path, or a connection string for a database kept in a file.</summary>
    public static bool IsLocalFile(string value)
    {
        var trimmed = value.Trim();
        return FilePathPattern().IsMatch(trimmed)
            || IsFileDataSource(trimmed)
            || ConnectionStringText.Split(trimmed)
                .Any(p => p.Value is not null && ConnectionStringText.IsServerName(p.Name) && IsFileDataSource(p.Value));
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

        if (UrlText.SchemeOf(server) is not null)
        {
            return UrlText.TryParse(server, out var url) && url.Hosts.All(h => h.IsLocal);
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
        return [.. entries.Zip(hosts, (text, host) =>
            Confirmed("connection_string", host.IsLocal, text + suffix, EndpointForm.CacheConnectionString))];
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
        if (parts.Length > 1 && parts.All(p => UrlText.SchemeOf(p) is { } scheme && _webSchemes.Contains(scheme)))
        {
            return [.. parts.SelectMany(p => ReadUri(p, endpointKey))];
        }

        return ReadUri(value, endpointKey);
    }

    private static List<RecognizedEndpoint> ReadUri(string value, bool endpointKey)
    {
        var scheme = UrlText.SchemeOf(value)!;
        var isWeb = _webSchemes.Contains(scheme);
        var isStorage = _storageSchemes.Contains(scheme);
        if (!isWeb && !isStorage && !_serviceSchemes.Contains(scheme))
        {
            return [];
        }

        if (!UrlText.TryParse(value, out var url) || (isWeb && url.Hosts.Count > 1))
        {
            return [Unparsed(value)];
        }

        var isLocal = url.Hosts.All(h => h.IsLocal);
        if (isStorage
            || (scheme.StartsWith("http", StringComparison.OrdinalIgnoreCase)
                && _storageHostSuffixes.Any(s => url.Hosts[0].Host.EndsWith(s, StringComparison.OrdinalIgnoreCase))))
        {
            return [Confirmed("storage_endpoint", isLocal, value, EndpointForm.Url)];
        }

        return isWeb
            ? [new RecognizedEndpoint("web_address", endpointKey ? "confirmed" : "inferred", isLocal, value)]
            : [Confirmed("service_uri", isLocal, value, EndpointForm.Url)];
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
        var parts = value.Split(',', StringSplitOptions.TrimEntries);
        var hasUserInfo = value.Contains('@', StringComparison.Ordinal);
        var found = new List<RecognizedEndpoint>();
        foreach (var part in parts)
        {
            if (!HostEntryText.TryParse(part, out var entry) || !qualifies(entry.Host))
            {
                return null;
            }

            // Next to credentials, a part with no "@" could be a piece of a password containing a comma.
            if (hasUserInfo && !entry.HasUserInfo && !(entry.Host.IsDottedName || entry.Host.IsIpAddress))
            {
                return null;
            }

            found.Add(Confirmed(kind, entry.Host.IsLocal, part, EndpointForm.Host));
        }

        return found;
    }
}
