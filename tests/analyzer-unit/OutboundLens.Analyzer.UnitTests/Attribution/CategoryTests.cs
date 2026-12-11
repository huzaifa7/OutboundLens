using OutboundLens.Analyzer.Attribution.Dependencies;
using OutboundLens.Analyzer.Core.Protocol;

namespace OutboundLens.Analyzer.UnitTests.Attribution;

/// <summary>Classification rules section 1: the category a finding shows by itself, row by row.</summary>
public sealed class CategoryTests
{
    private static string Setting(string value, string kind, string status = "confirmed") => Classification.Of(new ConfigurationFinding
    {
        Id = "0123456789abcdef0123456789abcdef",
        Status = status,
        Kind = kind,
        Label = "a",
        MaskedValue = value,
        Location = new SourceLocation { FilePath = "appsettings.json", Line = 1, Column = 1 },
        WorkspaceFolder = 0,
        ConfigKeyPath = "A:B",
        IsLocal = false,
        IsGitIgnored = false,
    });

    private static string Code(string pattern, string category, string value = "", string literalType = "none", string status = "unresolved") =>
        Classification.Of(new SourceFinding
        {
            Id = "0123456789abcdef0123456789abcdef",
            Status = status,
            Category = category,
            LiteralType = literalType,
            Label = "a",
            MaskedValue = value,
            PatternId = pattern,
            Api = "Client.Use",
            Location = new SourceLocation { FilePath = "A.cs", Line = 1, Column = 1 },
            WorkspaceFolder = 0,
            IsLocal = false,
            IsGitIgnored = false,
        });

    [Theory]
    [InlineData("db.sqlServer", "database")]
    [InlineData("cache.redis", "cache")]
    [InlineData("msg.kafka", "messaging")]
    [InlineData("storage.azureBlob", "storage")]
    public void Row_1_a_specific_client_decides_even_when_the_destination_is_unknown(string pattern, string category)
    {
        Assert.Equal(category, Code(pattern, category));
        Assert.Equal(category, Code(pattern, category, "***", "unknown", "inferred"));
        Assert.Equal(category, Code(pattern, category, "https://a.blob.core.windows.net/x", "web_address", "confirmed"));
    }

    [Theory]
    [InlineData("kafka.invalid:9092", "broker_address", "messaging")]
    [InlineData("https://files.invalid/in", "storage_endpoint", "storage")]
    [InlineData(@"\\files.invalid\reports", "storage_endpoint", "storage")]
    public void Rows_2_and_3_broker_and_storage_addresses(string value, string kind, string category) =>
        Assert.Equal(category, Setting(value, kind));

    [Theory]
    [InlineData("mongodb://a.invalid/x", "database")]
    [InlineData("mongodb+srv://a.invalid/x", "database")]
    [InlineData("postgres://a.invalid/x", "database")]
    [InlineData("POSTGRESQL://a.invalid/x", "database")]
    [InlineData("mysql://a.invalid/x", "database")]
    [InlineData("sqlserver://a.invalid/x", "database")]
    [InlineData("redis://a.invalid", "cache")]
    [InlineData("rediss://a.invalid", "cache")]
    [InlineData("amqp://a.invalid", "messaging")]
    [InlineData("amqps://a.invalid", "messaging")]
    [InlineData("kafka://a.invalid", "messaging")]
    [InlineData("mqtt://a.invalid", "messaging")]
    [InlineData("mqtts://a.invalid", "messaging")]
    [InlineData("nats://a.invalid", "messaging")]
    public void Rows_4_to_6_the_scheme_of_a_service_address(string value, string category) =>
        Assert.Equal(category, Setting(value, "service_uri"));

    [Theory]
    [InlineData("smtp://mail.invalid")]
    [InlineData("ftp://files.invalid")]
    [InlineData("sftp://files.invalid")]
    [InlineData("ldap://dir.invalid")]
    [InlineData("tcp://a.invalid:9000")]
    public void Mail_file_transfer_directory_and_plain_addresses_are_unclassified(string value) =>
        Assert.Equal("other", Setting(value, "service_uri"));

    [Theory]
    [InlineData("cache.invalid:6379,password=***", "cache")]
    [InlineData("AccountEndpoint=https://a.invalid/;AccountKey=***", "database")]
    [InlineData("DefaultEndpointsProtocol=***;AccountName=shop;AccountKey=***", "storage")]
    [InlineData("BlobEndpoint=https://a.invalid/;SharedAccessSignature=***", "storage")]
    [InlineData("Endpoint=sb://a.invalid/;SharedAccessKey=***", "messaging")]
    [InlineData("Server=a.invalid;Database=shop", "database")]
    [InlineData("Data Source=a.invalid", "database")]
    [InlineData("Initial Catalog=shop;Password=***", "database")]
    [InlineData("server=a.invalid;password=***", "database")]
    public void Rows_7_to_11_what_a_connection_string_shows(string value, string category) =>
        Assert.Equal(category, Setting(value, "connection_string"));

    [Theory]
    [InlineData("Host=a.invalid;Username=***;Password=***")]
    [InlineData("Endpoint=https://a.invalid/;Key=***")]
    public void A_connection_string_that_does_not_show_what_it_connects_to_is_unclassified(string value) =>
        Assert.Equal("other", Setting(value, "connection_string"));

    [Theory]
    [InlineData("https://shop.blob.core.windows.net/x", "web_address", "storage")]
    [InlineData("https://sqs.eu-west-1.amazonaws.com/1/orders", "web_address", "messaging")]
    [InlineData("shop.database.windows.net:1433", "host_port", "database")]
    [InlineData("Host=shop.redis.cache.windows.net;Password=***", "connection_string", "cache")]
    public void Row_12_a_recognised_cloud_host(string value, string kind, string category) =>
        Assert.Equal(category, Setting(value, kind));

    [Fact]
    public void Row_13_a_general_web_client_means_an_api()
    {
        Assert.Equal("http-api", Code("http.request", "http-api"));
        Assert.Equal("http-api", Code("http.request", "http-api", "***", "unknown", "inferred"));
        Assert.Equal("http-api", Code("http.request", "http-api", "https://a.invalid/", "web_address", "confirmed"));
    }

    [Fact]
    public void A_general_web_client_calling_a_storage_host_is_storage() =>
        Assert.Equal("storage", Code("http.request", "http-api", "https://shop.blob.core.windows.net/x", "web_address", "confirmed"));

    [Fact]
    public void Row_14_a_web_address_is_an_api_when_its_setting_or_name_suggests_an_endpoint()
    {
        // A confirmed web address in configuration is one under an endpoint key, such as PaymentsUrl.
        Assert.Equal("http-api", Setting("https://a.invalid/", "web_address"));
        Assert.Equal("http-api", Code("literal.named", "http-api", "https://a.invalid/", "web_address", "inferred"));
    }

    [Fact]
    public void Row_15_any_other_web_address_is_unclassified() =>
        // An inferred one is under a key such as TermsOfServiceLink.
        Assert.Equal("other", Setting("https://a.invalid/terms", "web_address", "inferred"));

    [Theory]
    [InlineData("***", "unknown", "inferred")]
    [InlineData("***", "unknown", "unresolved")]
    [InlineData("db.invalid:7000", "host_port", "confirmed")]
    public void Row_15_what_shows_nothing_about_itself_is_unclassified(string value, string kind, string status) =>
        Assert.Equal("other", Setting(value, kind, status));

    [Fact]
    public void A_named_value_takes_its_category_from_the_value()
    {
        Assert.Equal("database", Code("literal.named", "other", "Server=a.invalid;Database=x", "connection_string", "inferred"));
        Assert.Equal("cache", Code("literal.named", "cache", "redis://a.invalid", "service_uri", "inferred"));
        Assert.Equal("other", Code("literal.named", "other", "smtp://a.invalid", "service_uri", "inferred"));
    }
}
