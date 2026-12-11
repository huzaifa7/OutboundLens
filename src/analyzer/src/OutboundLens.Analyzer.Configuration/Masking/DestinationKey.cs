namespace OutboundLens.Analyzer.Configuration.Masking;

/// <summary>Where a masked value points. <see cref="Port"/> is empty when it is the default one.</summary>
internal sealed record Destination(string Protocol, string Host, string Port, string Resource);

/// <summary>
/// The destination a masked value names, written one way, so that findings naming the same place can be
/// grouped (classification rules section 3). It is made only from masked text.
/// </summary>
internal static class DestinationKey
{
    private static readonly Dictionary<string, string> _defaultPorts = new(StringComparer.Ordinal)
    {
        ["http"] = "80",
        ["https"] = "443",
        ["ws"] = "80",
        ["wss"] = "443",
        ["ftp"] = "21",
        ["sftp"] = "22",
        ["smtp"] = "25",
        ["ldap"] = "389",
        ["ldaps"] = "636",
        ["amqp"] = "5672",
        ["amqps"] = "5671",
        ["kafka"] = "9092",
        ["mqtt"] = "1883",
        ["mqtts"] = "8883",
        ["nats"] = "4222",
        ["redis"] = "6379",
        ["mongodb"] = "27017",
        ["postgres"] = "5432",
        ["postgresql"] = "5432",
        ["mysql"] = "3306",
        ["sqlserver"] = "1433",
    };

    /// <summary>The standard database, cache and broker ports, dropped where no scheme is written.</summary>
    private static readonly HashSet<string> _standardPorts = new(StringComparer.Ordinal)
    {
        "1433", "3306", "5432", "5672", "6379", "9092", "27017",
    };

    /// <summary>Schemes that a connection string would not state, so they cannot be part of the destination.</summary>
    private static readonly HashSet<string> _unstatedSchemes = new(StringComparer.Ordinal)
    {
        "postgres", "postgresql", "mysql", "sqlserver", "mongodb", "redis", "amqp", "kafka", "sb",
    };

    private static readonly string[] _serverNames =
        ["Server", "Data Source", "Addr", "Address", "Network Address", "Host", "Endpoint", "AccountEndpoint", "BlobEndpoint", "AccountName"];

    private static readonly string[] _databaseNames = ["Database", "Initial Catalog", "EntityPath"];

    /// <summary>The destination, or null if the value shows no particular place.</summary>
    public static Destination? Of(string maskedValue, bool isConnectionString)
    {
        if (maskedValue.Length == 0 || maskedValue == TokenRules.Mask)
        {
            return null;
        }

        if (maskedValue.StartsWith(@"\\", StringComparison.Ordinal))
        {
            return Share(maskedValue);
        }

        return isConnectionString ? ConnectionString(maskedValue) : Address(maskedValue);
    }

    private static Destination Address(string value)
    {
        var schemeEnd = value.IndexOf("://", StringComparison.Ordinal);
        var scheme = schemeEnd < 0 ? string.Empty : value[..schemeEnd].ToLowerInvariant();
        var rest = schemeEnd < 0 ? value : value[(schemeEnd + 3)..];

        var queryStart = rest.AsSpan().IndexOfAny('?', '#');
        if (queryStart >= 0)
        {
            rest = rest[..queryStart];
        }

        var slash = rest.IndexOf('/', StringComparison.Ordinal);
        var authority = slash < 0 ? rest : rest[..slash];
        var path = slash < 0 ? string.Empty : rest[slash..];
        authority = authority[(authority.LastIndexOf('@') + 1)..].ToLowerInvariant();

        var (host, port) = Hosts(authority.Split(','), scheme);
        return new Destination(_unstatedSchemes.Contains(scheme) ? string.Empty : scheme, host, port, path.Trim('/'));
    }

    /// <summary>
    /// One host with its port apart; or several, in the order written, each keeping a port that is not the
    /// default.
    /// </summary>
    private static (string Host, string Port) Hosts(string[] entries, string scheme)
    {
        var split = entries.Select(SplitPort).Select(e => (e.Host, Port: IsDefault(e.Port, scheme) ? string.Empty : e.Port)).ToList();
        return split.Count == 1
            ? split[0]
            : (string.Join(',', split.Select(e => e.Port.Length == 0 ? e.Host : $"{e.Host}:{e.Port}")), string.Empty);
    }

    /// <summary>"host:port" apart. The colons of an IPv6 address are not a port.</summary>
    private static (string Host, string Port) SplitPort(string entry)
    {
        var colon = entry.LastIndexOf(':');
        var isPort = colon > 0
            && colon < entry.Length - 1
            && entry.AsSpan(colon + 1).IndexOfAnyExceptInRange('0', '9') < 0
            && (entry[colon - 1] == ']' || entry.IndexOf(':', StringComparison.Ordinal) == colon);
        return isPort ? (entry[..colon], entry[(colon + 1)..]) : (entry, string.Empty);
    }

    private static bool IsDefault(string port, string scheme) =>
        scheme.Length == 0 ? _standardPorts.Contains(port) : _defaultPorts.GetValueOrDefault(scheme) == port;

    /// <summary>The server, port and database; null if no field gives a server.</summary>
    private static Destination? ConnectionString(string value)
    {
        var fields = new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase);
        foreach (var part in value.Split(';'))
        {
            var equals = part.IndexOf('=', StringComparison.Ordinal);
            if (equals > 0)
            {
                fields.TryAdd(part[..equals].Trim(), part[(equals + 1)..].Trim().Trim('\''));
            }
        }

        var server = _serverNames.Select(fields.GetValueOrDefault).FirstOrDefault(v => v is not null);
        if (server is null)
        {
            // A cache connection string starts with the server and lists options after commas.
            var first = value.Split(',')[0];
            return first.Contains('=', StringComparison.Ordinal) ? null : Address(first);
        }

        var database = _databaseNames.Select(fields.GetValueOrDefault).FirstOrDefault(v => v is not null) ?? string.Empty;
        var portField = fields.GetValueOrDefault("Port") ?? string.Empty;

        if (server.Contains("://", StringComparison.Ordinal))
        {
            var address = Address(server);
            var resource = string.Join('/', new[] { address.Resource, database }.Where(r => r.Length > 0));
            return address with { Resource = resource };
        }

        server = server.ToLowerInvariant();
        if (server.StartsWith("tcp:", StringComparison.Ordinal))
        {
            server = server[4..];
        }

        // SQL Server writes "server,port" and most others "server:port".
        var entries = server.Split(',', StringSplitOptions.TrimEntries);
        if (entries is [var name, var number] && number.Length > 0 && number.All(char.IsAsciiDigit))
        {
            entries = [$"{name}:{number}"];
        }

        if (entries.Length == 1 && SplitPort(entries[0]).Port.Length == 0 && portField.Length > 0)
        {
            var port = IsDefault(portField, string.Empty) ? string.Empty : portField;
            return new Destination(string.Empty, entries[0], port, database);
        }

        var (host, written) = Hosts(entries, string.Empty);
        return new Destination(string.Empty, host, written, database);
    }

    /// <summary>The server is the host; the share, and whatever is shown after it, is the resource.</summary>
    private static Destination Share(string value)
    {
        var rest = value[2..];
        var slash = rest.IndexOf('\\', StringComparison.Ordinal);
        var server = slash < 0 ? rest : rest[..slash];
        var resource = slash < 0 ? string.Empty : rest[slash..].Trim('\\');
        return new Destination("unc", server[(server.LastIndexOf('@') + 1)..].ToLowerInvariant(), string.Empty, resource);
    }
}
