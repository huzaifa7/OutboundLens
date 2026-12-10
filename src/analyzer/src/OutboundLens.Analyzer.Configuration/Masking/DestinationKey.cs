namespace OutboundLens.Analyzer.Configuration.Masking;

/// <summary>
/// The destination a masked value names, written one way, so that findings naming the same place can be
/// grouped (F2 research R8, F3 research R5). It is made only from masked text.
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
        ["amqp"] = "5672",
        ["amqps"] = "5671",
        ["redis"] = "6379",
        ["mongodb"] = "27017",
        ["postgres"] = "5432",
        ["postgresql"] = "5432",
        ["mysql"] = "3306",
    };

    /// <summary>The ports of SQL Server, PostgreSQL, MySQL and Redis, as connection strings write them.</summary>
    private static readonly string[] _connectionPorts = ["1433", "5432", "3306", "6379"];

    private static readonly string[] _serverNames =
        ["Server", "Data Source", "Addr", "Address", "Network Address", "Host", "Endpoint", "AccountEndpoint", "BlobEndpoint", "AccountName"];

    private static readonly string[] _databaseNames = ["Database", "Initial Catalog", "EntityPath"];

    /// <summary>The destination, or null if the value is wholly masked and so names no particular place.</summary>
    public static string? Of(string maskedValue, bool isConnectionString)
    {
        if (maskedValue == TokenRules.Mask)
        {
            return null;
        }

        return isConnectionString ? ConnectionString(maskedValue) : Address(maskedValue);
    }

    /// <summary>Without user information, default port or trailing slash, and with scheme and host in lower case.</summary>
    private static string Address(string value)
    {
        var schemeEnd = value.IndexOf("://", StringComparison.Ordinal);
        var scheme = schemeEnd < 0 ? string.Empty : value[..schemeEnd].ToLowerInvariant();
        var rest = schemeEnd < 0 ? value : value[(schemeEnd + 3)..];

        var authorityEnd = rest.AsSpan().IndexOfAny("/?#");
        var authority = authorityEnd < 0 ? rest : rest[..authorityEnd];
        var tail = authorityEnd < 0 ? string.Empty : rest[authorityEnd..];

        authority = authority[(authority.LastIndexOf('@') + 1)..].ToLowerInvariant();
        if (_defaultPorts.TryGetValue(scheme, out var port) && authority.EndsWith(":" + port, StringComparison.Ordinal))
        {
            authority = authority[..^(port.Length + 1)];
        }

        var pathEnd = tail.AsSpan().IndexOfAny("?#");
        var path = pathEnd < 0 ? tail : tail[..pathEnd];
        var query = pathEnd < 0 ? string.Empty : tail[pathEnd..];
        return $"{scheme}://{authority}{path.TrimEnd('/')}{query}";
    }

    /// <summary>The server, port and database; the whole text if it names no server.</summary>
    private static string ConnectionString(string value)
    {
        var fields = new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase);
        foreach (var part in value.Split(';'))
        {
            var equals = part.IndexOf('=', StringComparison.Ordinal);
            if (equals > 0)
            {
                fields.TryAdd(part[..equals].Trim(), part[(equals + 1)..].Trim());
            }
        }

        var server = _serverNames.Select(fields.GetValueOrDefault).FirstOrDefault(v => v is not null);
        if (server is null)
        {
            // A cache connection string starts with the server and lists options after commas.
            var first = value.Split(',')[0];
            if (first.Contains('=', StringComparison.Ordinal))
            {
                return value;
            }

            server = first;
        }

        server = server.ToLowerInvariant();
        if (server.StartsWith("tcp:", StringComparison.Ordinal))
        {
            server = server[4..];
        }

        if (server.Contains("://", StringComparison.Ordinal))
        {
            server = Address(server);
        }

        // SQL Server writes "server,port" and most others "server:port".
        var port = fields.GetValueOrDefault("Port");
        var separator = server.LastIndexOfAny([',', ':']);
        if (separator > 0 && server[(separator + 1)..] is { Length: > 0 } written && written.All(char.IsAsciiDigit))
        {
            port = written;
            server = server[..separator];
        }

        if (port is not null && _connectionPorts.Contains(port))
        {
            port = null;
        }

        var database = _databaseNames.Select(fields.GetValueOrDefault).FirstOrDefault(v => v is not null);
        return $"{server}\0{port}\0{database}";
    }
}
