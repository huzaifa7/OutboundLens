using System.Text.RegularExpressions;

namespace OutboundLens.Analyzer.Attribution.Dependencies;

/// <summary>What a recognised cloud host says: the category, and the product where only one uses that host.</summary>
internal sealed record CloudHost(string Category, string? Product);

/// <summary>
/// The cloud hosts and products that evidence can show (classification rules section 2). A product is named
/// only where a host, a client library or a scheme identifies it; nothing is guessed from a name.
/// </summary>
internal static class Products
{
    private const string SqlServer = "sql-server";
    private const string AzureSql = "azure-sql";
    private const string PostgreSql = "postgresql";
    private const string AzurePostgreSql = "azure-postgresql";
    private const string MySql = "mysql";
    private const string AzureMySql = "azure-mysql";
    private const string Oracle = "oracle";
    private const string MongoDb = "mongodb";
    private const string MongoDbAtlas = "mongodb-atlas";
    private const string CosmosDb = "cosmos-db";
    private const string Redis = "redis";
    private const string AzureRedis = "azure-redis";
    private const string RabbitMq = "rabbitmq";
    private const string Kafka = "kafka";
    private const string ServiceBus = "azure-service-bus";
    private const string EventHubs = "azure-event-hubs";
    private const string Sqs = "amazon-sqs";
    private const string AzureBlob = "azure-blob";
    private const string AzureQueue = "azure-queue";
    private const string AzureTable = "azure-table";
    private const string AzureFiles = "azure-files";
    private const string S3 = "amazon-s3";

    private const string Database = "database";
    private const string Cache = "cache";
    private const string Messaging = "messaging";
    private const string Storage = "storage";

    /// <summary>Whole labels only: "myblob.core.windows.net" is not under "blob.core.windows.net".</summary>
    private static readonly (Regex Host, CloudHost Is)[] _hosts =
    [
        Under(@"database\.windows\.net", Database, AzureSql),
        Under(@"postgres\.database\.azure\.com", Database, AzurePostgreSql),
        Under(@"mysql\.database\.azure\.com", Database, AzureMySql),
        Under(@"documents\.azure\.com", Database, CosmosDb),
        Under(@"mongodb\.net", Database, MongoDbAtlas),
        Under(@"rds\.amazonaws\.com", Database, null),
        Under(@"redis\.cache\.windows\.net", Cache, AzureRedis),
        Under(@"cache\.amazonaws\.com", Cache, null),
        // Service Bus and Event Hubs share this one.
        Under(@"servicebus\.windows\.net", Messaging, null),
        Matching(@"^sqs\.[^.]+\.amazonaws\.com$", Messaging, Sqs),
        Under(@"blob\.core\.windows\.net", Storage, AzureBlob),
        Under(@"queue\.core\.windows\.net", Storage, AzureQueue),
        Under(@"table\.core\.windows\.net", Storage, AzureTable),
        Under(@"file\.core\.windows\.net", Storage, AzureFiles),
        Matching(@"^(.+\.)?s3(\.[^.]+)?\.amazonaws\.com$", Storage, S3),
    ];

    private static readonly Dictionary<string, string> _patterns = new(StringComparer.Ordinal)
    {
        ["db.sqlServer"] = SqlServer,
        ["db.postgres"] = PostgreSql,
        ["db.mysql"] = MySql,
        ["db.oracle"] = Oracle,
        ["db.mongo"] = MongoDb,
        ["db.cosmos"] = CosmosDb,
        ["msg.rabbit"] = RabbitMq,
        ["msg.serviceBus"] = ServiceBus,
        ["msg.eventHubs"] = EventHubs,
        ["msg.kafka"] = Kafka,
        ["msg.sqs"] = Sqs,
        ["cache.redis"] = Redis,
        ["cache.redisRegistration"] = Redis,
        ["storage.azureBlob"] = AzureBlob,
        ["storage.azureQueue"] = AzureQueue,
        ["storage.azureTable"] = AzureTable,
        ["storage.s3"] = S3,
    };

    /// <summary>The calls that choose the database for Entity Framework, which share one pattern.</summary>
    private static readonly Dictionary<string, string> _calls = new(StringComparer.Ordinal)
    {
        ["UseSqlServer"] = SqlServer,
        ["UseNpgsql"] = PostgreSql,
        ["UseMySql"] = MySql,
        ["UseMySQL"] = MySql,
        ["UseOracle"] = Oracle,
        ["UseCosmos"] = CosmosDb,
    };

    private static readonly Dictionary<string, string> _schemes = new(StringComparer.OrdinalIgnoreCase)
    {
        ["postgres"] = PostgreSql,
        ["postgresql"] = PostgreSql,
        ["mysql"] = MySql,
        ["sqlserver"] = SqlServer,
        ["mongodb"] = MongoDb,
        ["mongodb+srv"] = MongoDb,
        ["redis"] = Redis,
        ["rediss"] = Redis,
        ["kafka"] = Kafka,
        ["s3"] = S3,
    };

    /// <summary>Each cloud product with the engine it is a version of.</summary>
    private static readonly Dictionary<string, string> _refines = new(StringComparer.Ordinal)
    {
        [AzureSql] = SqlServer,
        [AzurePostgreSql] = PostgreSql,
        [AzureMySql] = MySql,
        [MongoDbAtlas] = MongoDb,
        [AzureRedis] = Redis,
    };

    /// <summary>What the host says, or null if it is not a recognised one.</summary>
    public static CloudHost? OfHost(string host) => _hosts.FirstOrDefault(h => h.Host.IsMatch(host)).Is;

    /// <summary>The product of the client library that the code uses.</summary>
    public static string? OfCode(string patternId, string api) =>
        patternId == "db.efCore"
            ? _calls.GetValueOrDefault(api[(api.LastIndexOf('.') + 1)..])
            : _patterns.GetValueOrDefault(patternId);

    public static string? OfScheme(string scheme) => _schemes.GetValueOrDefault(scheme);

    /// <summary>
    /// The one product that all of these agree on, or null. A cloud product and its engine agree, and the
    /// cloud product is the answer (spec FR-005).
    /// </summary>
    public static string? Agreed(IReadOnlySet<string> named)
    {
        var engines = named.Select(_refines.GetValueOrDefault).Where(engine => engine is not null).ToHashSet();
        var left = named.Where(p => !engines.Contains(p)).Take(2).ToList();
        return left is [var only] ? only : null;
    }

    private static (Regex, CloudHost) Under(string domain, string category, string? product) =>
        Matching($@"^.+\.{domain}$", category, product);

    private static (Regex, CloudHost) Matching(string pattern, string category, string? product) =>
        (new Regex(pattern, RegexOptions.IgnoreCase | RegexOptions.CultureInvariant | RegexOptions.NonBacktracking), new CloudHost(category, product));
}
