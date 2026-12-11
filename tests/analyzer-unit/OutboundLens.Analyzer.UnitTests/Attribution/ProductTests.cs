using OutboundLens.Analyzer.Core.Protocol;

namespace OutboundLens.Analyzer.UnitTests.Attribution;

/// <summary>Classification rules section 2 and spec FR-005: the product, only where the evidence shows it.</summary>
public sealed class ProductTests : IDisposable
{
    private readonly AttributionHarness _repo = new();

    public ProductTests() => _repo.Web("One");

    public void Dispose() => _repo.Dispose();

    private ExternalDependency The(string findingId)
    {
        _repo.Run();
        return _repo.Dependency(Assert.Single(_repo.DependenciesOf(findingId)));
    }

    [Theory]
    [InlineData("a.database.windows.net", "database", "azure-sql")]
    [InlineData("a.postgres.database.azure.com", "database", "azure-postgresql")]
    [InlineData("a.mysql.database.azure.com", "database", "azure-mysql")]
    [InlineData("a.documents.azure.com", "database", "cosmos-db")]
    [InlineData("a.b.mongodb.net", "database", "mongodb-atlas")]
    [InlineData("a.x.eu-west-1.rds.amazonaws.com", "database", null)]
    [InlineData("A.Redis.Cache.Windows.Net", "cache", "azure-redis")]
    [InlineData("a.x.cache.amazonaws.com", "cache", null)]
    [InlineData("a.servicebus.windows.net", "messaging", null)]
    [InlineData("sqs.eu-west-1.amazonaws.com", "messaging", "amazon-sqs")]
    [InlineData("a.blob.core.windows.net", "storage", "azure-blob")]
    [InlineData("a.queue.core.windows.net", "storage", "azure-queue")]
    [InlineData("a.table.core.windows.net", "storage", "azure-table")]
    [InlineData("a.file.core.windows.net", "storage", "azure-files")]
    [InlineData("s3.amazonaws.com", "storage", "amazon-s3")]
    [InlineData("bucket.s3.amazonaws.com", "storage", "amazon-s3")]
    [InlineData("s3.eu-west-1.amazonaws.com", "storage", "amazon-s3")]
    [InlineData("bucket.s3.eu-west-1.amazonaws.com", "storage", "amazon-s3")]
    public void A_cloud_host_gives_its_category_and_product(string host, string category, string? product)
    {
        var finding = _repo.Setting("One/appsettings.json", $"https://{host}/x");

        var dependency = The(finding);

        Assert.Equal((category, product), (dependency.Category, dependency.Product));
    }

    [Theory]
    [InlineData("notblob.core.windows.net.invalid")]
    [InlineData("myblob.core.windows.net")]
    [InlineData("database.windows.net")]
    [InlineData("a.fakes3.amazonaws.com")]
    [InlineData("sqs.amazonaws.com.invalid")]
    public void A_host_suffix_counts_only_in_whole_labels(string host)
    {
        var finding = _repo.Setting("One/appsettings.json", $"https://{host}/x", status: "inferred");

        var dependency = The(finding);

        Assert.Equal(("other", (string?)null), (dependency.Category, dependency.Product));
    }

    [Theory]
    [InlineData("db.sqlServer", "SqlConnection", "database", "sql-server")]
    [InlineData("db.postgres", "NpgsqlConnection", "database", "postgresql")]
    [InlineData("db.mysql", "MySqlConnection", "database", "mysql")]
    [InlineData("db.oracle", "OracleConnection", "database", "oracle")]
    [InlineData("db.mongo", "MongoClient", "database", "mongodb")]
    [InlineData("db.cosmos", "CosmosClient", "database", "cosmos-db")]
    [InlineData("db.efCore", "DbContextOptionsBuilder.UseSqlServer", "database", "sql-server")]
    [InlineData("db.efCore", "DbContextOptionsBuilder.UseNpgsql", "database", "postgresql")]
    [InlineData("db.efCore", "DbContextOptionsBuilder.UseMySql", "database", "mysql")]
    [InlineData("db.efCore", "DbContextOptionsBuilder.UseMySQL", "database", "mysql")]
    [InlineData("db.efCore", "DbContextOptionsBuilder.UseOracle", "database", "oracle")]
    [InlineData("db.efCore", "DbContextOptionsBuilder.UseCosmos", "database", "cosmos-db")]
    [InlineData("msg.rabbit", "ConnectionFactory.HostName", "messaging", "rabbitmq")]
    [InlineData("msg.serviceBus", "ServiceBusClient", "messaging", "azure-service-bus")]
    [InlineData("msg.eventHubs", "EventHubProducerClient", "messaging", "azure-event-hubs")]
    [InlineData("msg.kafka", "ProducerConfig.BootstrapServers", "messaging", "kafka")]
    [InlineData("msg.sqs", "AmazonSQSConfig.ServiceURL", "messaging", "amazon-sqs")]
    [InlineData("cache.redis", "ConnectionMultiplexer.Connect", "cache", "redis")]
    [InlineData("cache.redisRegistration", "RedisCacheOptions.Configuration", "cache", "redis")]
    [InlineData("storage.azureBlob", "BlobServiceClient", "storage", "azure-blob")]
    [InlineData("storage.azureQueue", "QueueClient", "storage", "azure-queue")]
    [InlineData("storage.azureTable", "TableClient", "storage", "azure-table")]
    [InlineData("storage.s3", "AmazonS3Config.ServiceURL", "storage", "amazon-s3")]
    [InlineData("http.request", "HttpClient.GetAsync", "http-api", null)]
    public void The_client_the_code_uses_names_the_product(string pattern, string api, string category, string? product)
    {
        var finding = _repo.Code("One/A.cs", "a.invalid:7000", category: category, pattern: pattern, api: api, literalType: "host_port");

        Assert.Equal(product, The(finding).Product);
    }

    [Theory]
    [InlineData("postgres://a.invalid/x", "postgresql")]
    [InlineData("postgresql://a.invalid/x", "postgresql")]
    [InlineData("mysql://a.invalid/x", "mysql")]
    [InlineData("sqlserver://a.invalid/x", "sql-server")]
    [InlineData("mongodb://a.invalid/x", "mongodb")]
    [InlineData("mongodb+srv://a.invalid/x", "mongodb")]
    [InlineData("redis://a.invalid", "redis")]
    [InlineData("rediss://a.invalid", "redis")]
    [InlineData("kafka://a.invalid", "kafka")]
    [InlineData("s3://bucket/key", "amazon-s3")]
    [InlineData("amqp://a.invalid", null)]
    [InlineData("https://a.invalid", null)]
    public void A_scheme_can_name_the_product(string value, string? product)
    {
        var finding = _repo.Setting("One/appsettings.json", value, "service_uri");

        Assert.Equal(product, The(finding).Product);
    }

    [Fact]
    public void A_cloud_version_of_a_product_agrees_with_it_and_is_the_one_shown()
    {
        var setting = _repo.Setting("One/appsettings.json", "Server=a.database.windows.net;Database=x", "connection_string");
        _repo.Code(
            "One/A.cs", "Server=a.database.windows.net;Database=x",
            category: "database", pattern: "db.sqlServer", literalType: "connection_string");

        Assert.Equal("azure-sql", The(setting).Product);
    }

    [Fact]
    public void Evidence_naming_different_products_gives_none()
    {
        var one = _repo.Code("One/A.cs", "a.invalid:7000", category: "database", pattern: "db.postgres", literalType: "host_port");
        _repo.Code("One/B.cs", "a.invalid:7000", category: "database", pattern: "db.mysql", literalType: "host_port");

        Assert.Null(The(one).Product);
    }

    [Fact]
    public void Evidence_that_names_no_product_does_not_contradict_one_that_does()
    {
        var setting = _repo.Setting("One/appsettings.json", "Server=a.invalid;Database=x", "connection_string");
        _repo.Code("One/A.cs", "Server=a.invalid;Database=x", category: "database", pattern: "db.sqlServer", literalType: "connection_string");

        Assert.Equal("sql-server", The(setting).Product);
    }

    [Fact]
    public void Code_matched_by_setting_name_can_name_the_product()
    {
        var setting = _repo.Setting("One/appsettings.json", "Server=a.invalid;Database=x", "connection_string", key: "ConnectionStrings:Db");
        _repo.Code(
            "One/A.cs", null,
            new SourceReference { Type = "configuration_key", Name = "ConnectionStrings:Db" },
            category: "database", pattern: "db.sqlServer");

        Assert.Equal("sql-server", The(setting).Product);
    }
}
