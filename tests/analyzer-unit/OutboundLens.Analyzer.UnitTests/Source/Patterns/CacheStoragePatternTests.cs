namespace OutboundLens.Analyzer.UnitTests.Source.Patterns;

/// <summary>One detecting and one non-detecting case per caching and storage pattern (source-discovery-rules.md section 3).</summary>
public sealed class CacheStoragePatternTests
{
    [Theory]
    [InlineData("StackExchange.Redis", "var x = ConnectionMultiplexer.Connect(\"cache.invalid:6379,password=a\");", "cache.redis", "cache", "ConnectionMultiplexer.Connect")]
    [InlineData("StackExchange.Redis", "var x = await ConnectionMultiplexer.ConnectAsync(\"cache.invalid:6379\");", "cache.redis", "cache", "ConnectionMultiplexer.ConnectAsync")]
    [InlineData("StackExchange.Redis", "var x = ConnectionMultiplexer.Connect(\"redis\");", "cache.redis", "cache", "ConnectionMultiplexer.Connect")]
    [InlineData("Microsoft.Extensions.DependencyInjection", "services.AddStackExchangeRedisCache(o => o.Configuration = \"cache.invalid:6379\");", "cache.redisRegistration", "cache", "AddStackExchangeRedisCache")]
    [InlineData("Azure.Storage.Blobs", "var x = new BlobServiceClient(new Uri(\"https://acct.blob.core.windows.net\"), c);", "storage.azureBlob", "storage", "new BlobServiceClient")]
    [InlineData("Azure.Storage.Blobs", "var x = new BlobContainerClient(new Uri(\"https://acct.blob.core.windows.net/box\"));", "storage.azureBlob", "storage", "new BlobContainerClient")]
    [InlineData("Azure.Storage.Blobs", "var x = new BlobClient(new Uri(\"https://acct.blob.core.windows.net/box/a\"));", "storage.azureBlob", "storage", "new BlobClient")]
    [InlineData("Azure.Storage.Queues", "var x = new QueueServiceClient(new Uri(\"https://acct.queue.core.windows.net\"));", "storage.azureQueue", "storage", "new QueueServiceClient")]
    [InlineData("Azure.Storage.Queues", "var x = new QueueClient(new Uri(\"https://acct.queue.core.windows.net/q\"));", "storage.azureQueue", "storage", "new QueueClient")]
    [InlineData("Azure.Data.Tables", "var x = new TableServiceClient(new Uri(\"https://acct.table.core.windows.net\"));", "storage.azureTable", "storage", "new TableServiceClient")]
    [InlineData("Azure.Data.Tables", "var x = new TableClient(new Uri(\"https://acct.table.core.windows.net/t\"));", "storage.azureTable", "storage", "new TableClient")]
    [InlineData("Amazon.S3", "var x = new AmazonS3Config { ServiceURL = \"https://s3.invalid\" };", "storage.s3", "storage", "AmazonS3Config.ServiceURL")]
    public void Detects(string import, string code, string patternId, string category, string api) =>
        PatternAssert.Detects($"using System; using {import}; {code}", patternId, category, api);

    [Theory]
    [InlineData("StackExchange.Redis", "var x = ConnectionMultiplexer.Parse(\"cache.invalid:6379\");")]
    [InlineData("Microsoft.Extensions.DependencyInjection", "services.AddMemoryCache(o => o.Configuration = value);")]
    [InlineData("Azure.Storage.Blobs", "var x = new BlobServiceClient();")]
    [InlineData("Azure.Storage.Queues", "var x = new QueueClientOptions();")]
    [InlineData("Azure.Data.Tables", "var x = new TableClientOptions();")]
    [InlineData("Amazon.S3", "var x = new AmazonS3Config { ForcePathStyle = true };")]
    public void Reports_nothing(string import, string code) => PatternAssert.ReportsNothing($"using {import}; {code}");

    [Fact]
    public void A_storage_connection_string_never_shows_its_key()
    {
        var finding = Assert.Single(SourceHarness.Find(
            "using Azure.Storage.Blobs; var x = new BlobServiceClient(\"DefaultEndpointsProtocol=https;AccountName=acct;AccountKey=hunter2hunter2\", c);"));

        Assert.DoesNotContain("hunter2", finding.MaskedValue + finding.Label, StringComparison.Ordinal);
    }
}
