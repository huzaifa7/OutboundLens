using OutboundLens.Analyzer.Configuration.Masking;
using OutboundLens.Analyzer.Core.Protocol;

namespace OutboundLens.Analyzer.Attribution.Dependencies;

/// <summary>
/// The category one finding shows by itself (classification rules section 1). What a dependency is then
/// called depends on all of its evidence.
/// </summary>
internal static class Classification
{
    public const string Unclassified = "other";

    private const string Database = "database";
    private const string Cache = "cache";
    private const string Messaging = "messaging";
    private const string Storage = "storage";
    private const string HttpApi = "http-api";

    /// <summary>The pattern of a value found by its name alone, which says nothing about what uses it.</summary>
    private const string NamedValue = "literal.named";

    private const string ConnectionStringKind = "connection_string";

    private static readonly Dictionary<string, string> _schemes = new(StringComparer.OrdinalIgnoreCase)
    {
        ["mongodb"] = Database,
        ["mongodb+srv"] = Database,
        ["postgres"] = Database,
        ["postgresql"] = Database,
        ["mysql"] = Database,
        ["sqlserver"] = Database,
        ["redis"] = Cache,
        ["rediss"] = Cache,
        ["amqp"] = Messaging,
        ["amqps"] = Messaging,
        ["kafka"] = Messaging,
        ["mqtt"] = Messaging,
        ["mqtts"] = Messaging,
        ["nats"] = Messaging,
    };

    public static string Of(ConfigurationFinding finding) =>
        Shown(finding.Kind, finding.MaskedValue)
        // Only a key that names an endpoint makes a web address confirmed.
        ?? (finding is { Kind: "web_address", Status: "confirmed" } ? HttpApi : Unclassified);

    public static string Of(SourceFinding finding)
    {
        var named = finding.PatternId == NamedValue;
        if (!named && finding.Category is Database or Cache or Messaging or Storage)
        {
            return finding.Category;
        }

        if (Shown(finding.LiteralType, finding.MaskedValue) is { } shown)
        {
            return shown;
        }

        if (!named)
        {
            return finding.Category == HttpApi ? HttpApi : Unclassified;
        }

        return finding.LiteralType == "web_address" ? HttpApi : Unclassified;
    }

    /// <summary>The scheme written at the start of an address, or an empty string.</summary>
    public static string SchemeOf(string value)
    {
        var end = value.IndexOf("://", StringComparison.Ordinal);
        return end < 0 ? string.Empty : value[..end];
    }

    /// <summary>What the value itself shows (rows 2 to 12), or null if it shows nothing.</summary>
    private static string? Shown(string kind, string value)
    {
        var own = kind switch
        {
            "broker_address" => Messaging,
            "storage_endpoint" => Storage,
            "service_uri" => _schemes.GetValueOrDefault(SchemeOf(value)),
            ConnectionStringKind => OfConnectionString(value),
            _ => null,
        };
        if (own is not null)
        {
            return own;
        }

        var host = DestinationKey.Of(value, kind == ConnectionStringKind)?.Host;
        return host is null ? null : Products.OfHost(host.Split(',')[0])?.Category;
    }

    private static string? OfConnectionString(string value)
    {
        // A cache connection string is a server followed by options after commas.
        var comma = value.IndexOf(',', StringComparison.Ordinal);
        if (comma > 0 && value.AsSpan(0, comma).IndexOfAny('=', ';') < 0 && value.IndexOf('=', comma) > 0)
        {
            return Cache;
        }

        var fields = new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase);
        foreach (var part in value.Split(';'))
        {
            var equals = part.IndexOf('=', StringComparison.Ordinal);
            if (equals > 0)
            {
                fields.TryAdd(part[..equals].Trim(), part[(equals + 1)..].Trim().Trim('\''));
            }
        }

        if (fields.ContainsKey("AccountEndpoint"))
        {
            return Database;
        }

        if (fields.ContainsKey("AccountName") || fields.ContainsKey("BlobEndpoint"))
        {
            return Storage;
        }

        if (fields.TryGetValue("Endpoint", out var endpoint) && endpoint.StartsWith("sb://", StringComparison.OrdinalIgnoreCase))
        {
            return Messaging;
        }

        return fields.ContainsKey("Database") || fields.ContainsKey("Initial Catalog")
            || fields.ContainsKey("Data Source") || fields.ContainsKey("Server")
            ? Database
            : null;
    }
}
