using OutboundLens.Analyzer.Configuration.Masking;

namespace OutboundLens.Analyzer.UnitTests.Configuration;

/// <summary>
/// Classification rules section 3 and spec FR-009: one destination for every way of writing it, and nothing
/// else merged. The inputs are masked values, which is all the analyzer ever compares.
/// </summary>
public sealed class DestinationKeyTests
{
    private static Destination? Url(string value) => DestinationKey.Of(value, isConnectionString: false);

    private static Destination? Connection(string value) => DestinationKey.Of(value, isConnectionString: true);

    /// <summary>"protocol|host|port|resource".</summary>
    private static string Parts(Destination? d) => d is null ? "none" : $"{d.Protocol}|{d.Host}|{d.Port}|{d.Resource}";

    [Theory]
    [InlineData("https://orders.invalid/v1", "https|orders.invalid||v1")]
    [InlineData("HTTPS://Orders.Invalid/V1", "https|orders.invalid||V1")]
    [InlineData("https://orders.invalid:443/v1/", "https|orders.invalid||v1")]
    [InlineData("http://orders.invalid:80", "http|orders.invalid||")]
    [InlineData("http://orders.invalid:443", "http|orders.invalid|443|")]
    [InlineData("https://orders.invalid:8443/v1", "https|orders.invalid|8443|v1")]
    [InlineData("https://***@orders.invalid/v1?***#***", "https|orders.invalid||v1")]
    [InlineData("https://orders.invalid./v1", "https|orders.invalid.||v1")]
    [InlineData("https://orders.invalid/a%2Fb/c", "https|orders.invalid||a%2Fb/c")]
    [InlineData("https://orders.invalid/***/<***>", "https|orders.invalid||***/<***>")]
    [InlineData("https://[::1]:443/x", "https|[::1]||x")]
    [InlineData("ftp://files.invalid:21/in", "ftp|files.invalid||in")]
    [InlineData("smtp://mail.invalid:25", "smtp|mail.invalid||")]
    [InlineData("ldaps://dir.invalid:636", "ldaps|dir.invalid||")]
    public void An_address_is_split_into_protocol_host_port_and_resource(string value, string expected) =>
        Assert.Equal(expected, Parts(Url(value)));

    [Theory]
    [InlineData("postgres://db.invalid:5432/shop", "|db.invalid||shop")]
    [InlineData("postgresql://db.invalid:5432/shop", "|db.invalid||shop")]
    [InlineData("mysql://db.invalid:3306/shop", "|db.invalid||shop")]
    [InlineData("sqlserver://db.invalid:1433/shop", "|db.invalid||shop")]
    [InlineData("mongodb://db.invalid:27017/shop", "|db.invalid||shop")]
    [InlineData("redis://cache.invalid:6379", "|cache.invalid||")]
    [InlineData("amqp://mq.invalid:5672/orders", "|mq.invalid||orders")]
    [InlineData("kafka://mq.invalid:9092", "|mq.invalid||")]
    [InlineData("sb://shop.servicebus.windows.net/", "|shop.servicebus.windows.net||")]
    public void A_plain_scheme_that_a_connection_string_would_not_state_is_dropped(string value, string expected) =>
        Assert.Equal(expected, Parts(Url(value)));

    [Theory]
    [InlineData("rediss://cache.invalid:6380", "rediss|cache.invalid|6380|")]
    [InlineData("amqps://mq.invalid:5671", "amqps|mq.invalid||")]
    [InlineData("mongodb+srv://db.invalid/shop", "mongodb+srv|db.invalid||shop")]
    [InlineData("wss://live.invalid:443/feed", "wss|live.invalid||feed")]
    public void Secure_and_variant_schemes_are_kept(string value, string expected) => Assert.Equal(expected, Parts(Url(value)));

    [Theory]
    [InlineData("db.invalid:5432", "|db.invalid||")]
    [InlineData("mq.invalid:9092", "|mq.invalid||")]
    [InlineData("db.invalid:6000", "|db.invalid|6000|")]
    [InlineData("api.invalid:443", "|api.invalid|443|")]
    [InlineData("***@DB.invalid:1433", "|db.invalid||")]
    public void Without_a_scheme_only_the_standard_ports_are_dropped(string value, string expected) =>
        Assert.Equal(expected, Parts(Url(value)));

    [Fact]
    public void Several_hosts_stay_in_the_order_written_each_without_its_default_port()
    {
        Assert.Equal("|a.invalid,b.invalid||shop", Parts(Url("mongodb://A.invalid:27017,b.invalid:27017/shop")));
        Assert.Equal("|a.invalid:1,b.invalid||", Parts(Url("mongodb://a.invalid:1,b.invalid")));
        Assert.NotEqual(Url("mongodb://a.invalid,b.invalid/shop"), Url("mongodb://b.invalid,a.invalid/shop"));
    }

    [Theory]
    [InlineData("Server=db.invalid;Database=shop;Password=***", "|db.invalid||shop")]
    [InlineData("Database=shop;Server=DB.invalid;Encrypt=***;Connect Timeout=***", "|db.invalid||shop")]
    [InlineData("Data Source=tcp:db.invalid,1433;Initial Catalog=shop", "|db.invalid||shop")]
    [InlineData("Host=db.invalid;Port=5432;Database=shop", "|db.invalid||shop")]
    [InlineData("Server=db.invalid:3306;Database=shop", "|db.invalid||shop")]
    [InlineData("Server=db.invalid,1500;Database=shop", "|db.invalid|1500|shop")]
    [InlineData("Server=db.invalid;Port=6000;Database=shop", "|db.invalid|6000|shop")]
    [InlineData(@"Server=DB.invalid\SQLEXPRESS;Database=Shop", @"|db.invalid\sqlexpress||Shop")]
    [InlineData("Server=db.invalid;Database=Shop", "|db.invalid||Shop")]
    [InlineData("Server=db.invalid", "|db.invalid||")]
    [InlineData("Host=a.invalid:5432,b.invalid:5432;Database=shop", "|a.invalid,b.invalid||shop")]
    [InlineData("Endpoint=sb://shop.servicebus.windows.net/;SharedAccessKey=***;EntityPath=orders", "|shop.servicebus.windows.net||orders")]
    [InlineData("AccountEndpoint=https://shop.documents.azure.com:443/;AccountKey=***;Database=shop", "https|shop.documents.azure.com||shop")]
    [InlineData("BlobEndpoint=https://shop.blob.core.windows.net/invoices;SharedAccessSignature=***", "https|shop.blob.core.windows.net||invoices")]
    [InlineData("DefaultEndpointsProtocol=***;AccountName=Shop;AccountKey=***", "|shop||")]
    public void A_connection_string_is_read_from_its_server_port_and_database_fields(string value, string expected) =>
        Assert.Equal(expected, Parts(Connection(value)));

    [Theory]
    [InlineData("Host=amqps://mq.invalid:5671;Password=***", "amqps|mq.invalid||")]
    [InlineData("Host=rediss://cache.invalid", "rediss|cache.invalid||")]
    public void A_secure_scheme_inside_a_server_field_is_kept(string value, string expected) =>
        Assert.Equal(expected, Parts(Connection(value)));

    [Theory]
    [InlineData("Host=db.invalid;Database=shop;Password=***", "postgres://***@db.invalid:5432/shop")]
    [InlineData("Server=db.invalid;Database=shop", "sqlserver://db.invalid/shop")]
    [InlineData("AccountEndpoint=https://shop.documents.azure.com:443/;AccountKey=***", "https://shop.documents.azure.com/")]
    public void A_connection_string_and_a_service_address_can_name_one_destination(string connection, string address) =>
        Assert.Equal(Url(address), Connection(connection));

    [Theory]
    [InlineData("Server=db.invalid;Database=shop", "Server=db.invalid;Database=Shop")]
    [InlineData("Server=db.invalid;Database=shop", "Server=db.invalid;Database=billing")]
    [InlineData("Server=db.invalid;Database=shop", "Server=db.invalid")]
    [InlineData("Server=db.invalid;Database=shop", "Server=other.invalid;Database=shop")]
    [InlineData(@"Server=db.invalid\a;Database=shop", @"Server=db.invalid\b;Database=shop")]
    [InlineData("Server=localhost;Database=shop", "Server=127.0.0.1;Database=shop")]
    public void Other_servers_and_databases_stay_apart(string first, string second) =>
        Assert.NotEqual(Connection(first), Connection(second));

    [Theory]
    [InlineData("cache.invalid:6379,password=***,ssl=***", "|cache.invalid||")]
    [InlineData("Cache.invalid:6380,password=***", "|cache.invalid|6380|")]
    [InlineData("cache.invalid", "|cache.invalid||")]
    public void A_cache_connection_string_is_its_first_entry(string value, string expected) =>
        Assert.Equal(expected, Parts(Connection(value)));

    [Theory]
    [InlineData(@"\\Files.invalid\Reports", "unc|files.invalid||Reports")]
    [InlineData(@"\\files.invalid\Reports\", "unc|files.invalid||Reports")]
    [InlineData(@"\\***@files.invalid\Reports\***", @"unc|files.invalid||Reports\***")]
    public void A_network_share_is_its_server_and_share(string value, string expected) => Assert.Equal(expected, Parts(Url(value)));

    [Theory]
    [InlineData("***")]
    [InlineData("")]
    public void A_value_that_shows_nothing_has_no_destination(string value)
    {
        Assert.Null(Url(value));
        Assert.Null(Connection(value));
    }

    [Theory]
    [InlineData("Password=***;Timeout=***")]
    [InlineData("Database=shop")]
    public void A_connection_string_with_no_server_has_no_destination(string value) => Assert.Null(Connection(value));
}
