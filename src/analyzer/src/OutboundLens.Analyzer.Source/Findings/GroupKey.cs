using System.Security.Cryptography;
using System.Text;
using OutboundLens.Analyzer.Configuration.Masking;
using OutboundLens.Analyzer.Core.Protocol;

namespace OutboundLens.Analyzer.Source.Findings;

/// <summary>
/// Which occurrences refer to the same destination (spec FR-017, research R8). It is made only from what a
/// finding already shows, so no hash is ever derived from a secret.
/// </summary>
internal static class GroupKey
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

    /// <summary>The finding with its group set. One that names no particular destination is a group by itself.</summary>
    public static SourceFinding Apply(SourceFinding finding)
    {
        string? destination;
        if (finding.Status == "unresolved")
        {
            destination = finding.Reference is { Name: { } name } reference ? $"{reference.Type}\0{name}" : null;
        }
        else if (finding.MaskedValue == TokenRules.Mask)
        {
            destination = null;
        }
        else
        {
            destination = finding.LiteralType == "connection_string"
                ? ConnectionString(finding.MaskedValue)
                : Address(finding.MaskedValue);
        }

        if (destination is null)
        {
            return finding with { GroupKey = finding.Id };
        }

        var identity = $"group\0{finding.Category}\0{finding.Status}\0{finding.LiteralType}\0{destination}";
        return finding with { GroupKey = Convert.ToHexStringLower(SHA256.HashData(Encoding.UTF8.GetBytes(identity)).AsSpan(0, 16)) };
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
