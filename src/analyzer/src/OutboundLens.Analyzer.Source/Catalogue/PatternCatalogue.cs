namespace OutboundLens.Analyzer.Source.Catalogue;

/// <summary>
/// Every pattern of contracts/source-discovery-rules.md section 3 except <c>literal.named</c>, which is not
/// tied to an API. The names here are only ever compared with names in the scanned code.
/// </summary>
internal static class PatternCatalogue
{
    private const string Http = "http-api";
    private const string Database = "database";
    private const string Messaging = "messaging";
    private const string Cache = "cache";
    private const string Storage = "storage";

    private static readonly string[] _httpNamespace = ["System.Net.Http"];

    public static IReadOnlyList<CatalogEntry> Entries { get; } =
    [
        new()
        {
            PatternId = "http.baseAddress", Category = Http, Shape = PatternShape.Assignment, Types = ["HttpClient"],
            Namespaces = _httpNamespace, Members = ["BaseAddress"], ReportsNonLiteral = true, RequiresAbsoluteAddress = true,
            MatchesUnknownReceiver = true, RegistrationMethod = "AddHttpClient",
        },
        new()
        {
            PatternId = "http.request", Category = Http, Shape = PatternShape.InstanceCall, Types = ["HttpClient"],
            Namespaces = _httpNamespace,
            Members =
            [
                "GetAsync", "GetStringAsync", "GetByteArrayAsync", "GetStreamAsync", "PostAsync", "PutAsync", "PatchAsync", "DeleteAsync",
                "GetFromJsonAsync", "GetFromJsonAsAsyncEnumerable", "DeleteFromJsonAsync", "PostAsJsonAsync", "PutAsJsonAsync", "PatchAsJsonAsync",
            ],
            Key = "Url", RequiresAbsoluteAddress = true, MatchesUnknownReceiver = true,
        },
        new()
        {
            PatternId = "http.requestMessage", Category = Http, Shape = PatternShape.Construction, Types = ["HttpRequestMessage"],
            Namespaces = _httpNamespace, Argument = 1, Key = "Url", RequiresAbsoluteAddress = true,
        },
        new()
        {
            PatternId = "http.webRequest", Category = Http, Shape = PatternShape.StaticCall, Types = ["WebRequest"],
            Namespaces = ["System.Net"], Members = ["Create"], Key = "Url", RequiresAbsoluteAddress = true,
        },
        new()
        {
            PatternId = "http.restClient", Category = Http, Shape = PatternShape.Construction, Types = ["RestClient", "RestClientOptions"],
            Namespaces = ["RestSharp"], Key = "Url", ReportsNonLiteral = true, RequiresAbsoluteAddress = true,
            NonDestinationTypes = ["RestClientOptions", "HttpClient", "HttpClientHandler", "HttpMessageHandler"],
        },
        new()
        {
            PatternId = "http.refit", Category = Http, Shape = PatternShape.StaticCall, Types = ["RestService"], Namespaces = ["Refit"],
            Members = ["For"], Key = "Url", ReportsNonLiteral = true, RequiresAbsoluteAddress = true, NonDestinationTypes = ["HttpClient"],
        },
        new()
        {
            PatternId = "http.grpc", Category = Http, Shape = PatternShape.StaticCall, Types = ["GrpcChannel"],
            Namespaces = ["Grpc.Net.Client"], Members = ["ForAddress"], Key = "Url", ReportsNonLiteral = true, RequiresAbsoluteAddress = true,
        },
        new()
        {
            PatternId = "http.webSocket", Category = Http, Shape = PatternShape.InstanceCall, Types = ["ClientWebSocket"],
            Namespaces = ["System.Net.WebSockets"], Members = ["ConnectAsync"], Key = "Url", RequiresAbsoluteAddress = true,
        },

        Construction("db.sqlServer", Database, ["SqlConnection"], ["Microsoft.Data.SqlClient", "System.Data.SqlClient"]),
        Construction("db.postgres", Database, ["NpgsqlConnection"], ["Npgsql"]),
        new()
        {
            PatternId = "db.postgres", Category = Database, Shape = PatternShape.StaticCall, Types = ["NpgsqlDataSource"],
            Namespaces = ["Npgsql"], Members = ["Create"], Key = "ConnectionString", ReportsNonLiteral = true,
        },
        Construction("db.mysql", Database, ["MySqlConnection"], ["MySqlConnector", "MySql.Data.MySqlClient"]),
        Construction("db.oracle", Database, ["OracleConnection"], ["Oracle.ManagedDataAccess.Client"]),
        Construction("db.mongo", Database, ["MongoClient"], ["MongoDB.Driver"]),
        Construction("db.cosmos", Database, ["CosmosClient"], ["Microsoft.Azure.Cosmos"]),
        new()
        {
            PatternId = "db.efCore", Category = Database, Shape = PatternShape.ExtensionCall,
            Namespaces = ["Microsoft.EntityFrameworkCore"],
            Members = ["UseSqlServer", "UseNpgsql", "UseMySql", "UseMySQL", "UseOracle", "UseCosmos"],
            Key = "ConnectionString", ReportsNonLiteral = true,
        },

        new()
        {
            PatternId = "msg.rabbit", Category = Messaging, Shape = PatternShape.Assignment, Types = ["ConnectionFactory"],
            Namespaces = ["RabbitMQ.Client"], Members = ["HostName", "Uri"], ReportsNonLiteral = true,
        },
        Construction("msg.serviceBus", Messaging, ["ServiceBusClient"], ["Azure.Messaging.ServiceBus"]),
        Construction("msg.eventHubs", Messaging, ["EventHubProducerClient"], ["Azure.Messaging.EventHubs", "Azure.Messaging.EventHubs.Producer"]),
        Construction("msg.eventHubs", Messaging, ["EventHubConsumerClient"], ["Azure.Messaging.EventHubs", "Azure.Messaging.EventHubs.Consumer"]) with
        {
            Argument = 1,
        },
        new()
        {
            PatternId = "msg.kafka", Category = Messaging, Shape = PatternShape.Assignment,
            Types = ["ProducerConfig", "ConsumerConfig", "AdminClientConfig", "ClientConfig"],
            Namespaces = ["Confluent.Kafka"], Members = ["BootstrapServers"], ReportsNonLiteral = true,
        },
        new()
        {
            PatternId = "msg.sqs", Category = Messaging, Shape = PatternShape.Assignment, Types = ["AmazonSQSConfig"],
            Namespaces = ["Amazon.SQS"], Members = ["ServiceURL"], ReportsNonLiteral = true,
        },

        new()
        {
            PatternId = "cache.redis", Category = Cache, Shape = PatternShape.StaticCall, Types = ["ConnectionMultiplexer"],
            Namespaces = ["StackExchange.Redis"], Members = ["Connect", "ConnectAsync"],

            // A "Host" key also accepts a single-word server name, which Redis connection strings often are.
            Key = "Host", ReportsNonLiteral = true, NonDestinationTypes = ["ConfigurationOptions"],
        },
        new()
        {
            PatternId = "cache.redisRegistration", Category = Cache, Shape = PatternShape.RegistrationAssignment,
            Namespaces = ["Microsoft.Extensions.DependencyInjection"], Members = ["Configuration"],
            RegistrationMethod = "AddStackExchangeRedisCache", Key = "Host", ReportsNonLiteral = true,
        },

        Construction("storage.azureBlob", Storage, ["BlobServiceClient", "BlobContainerClient", "BlobClient"], ["Azure.Storage.Blobs"]),
        Construction("storage.azureQueue", Storage, ["QueueServiceClient", "QueueClient"], ["Azure.Storage.Queues"]),
        Construction("storage.azureTable", Storage, ["TableServiceClient", "TableClient"], ["Azure.Data.Tables"]),
        new()
        {
            PatternId = "storage.s3", Category = Storage, Shape = PatternShape.Assignment, Types = ["AmazonS3Config"],
            Namespaces = ["Amazon.S3"], Members = ["ServiceURL"], ReportsNonLiteral = true,
        },
    ];

    /// <summary>A client built from a connection string or endpoint.</summary>
    private static CatalogEntry Construction(string patternId, string category, string[] types, string[] namespaces) => new()
    {
        PatternId = patternId,
        Category = category,
        Shape = PatternShape.Construction,
        Types = types,
        Namespaces = namespaces,
        Key = "ConnectionString",
        ReportsNonLiteral = true,
    };
}
