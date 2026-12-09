using OutboundLens.Analyzer.Configuration.Parsing;
using OutboundLens.Analyzer.Configuration.Recognition;

namespace OutboundLens.Analyzer.UnitTests.Configuration;

/// <summary>Discovery rules sections 3 (keys) and 4 (recognition). All hosts are synthetic.</summary>
public sealed class RecognitionTests
{
    private static IReadOnlyList<RecognizedEndpoint> Recognize(string key, string value) =>
        ValueRecognizer.Recognize(new ConfigEntry(key.Split(':'), ':', value, 1, 1));

    private static void AssertSingle(string key, string value, string kind, string status = "confirmed")
    {
        var endpoint = Assert.Single(Recognize(key, value));
        Assert.Equal((kind, status), (endpoint.Kind, endpoint.Status));
    }

    [Theory]
    [InlineData("BaseUrl")]
    [InlineData("PaymentsURI")]
    [InlineData("ServiceEndpoint")]
    [InlineData("baseaddress")]
    [InlineData("ServerAddress")]
    [InlineData("RedisHost")]
    [InlineData("SmtpHostName")]
    [InlineData("DbServer")]
    [InlineData("Broker")]
    [InlineData("Brokers")]
    [InlineData("BootstrapServers")]
    [InlineData("OrdersConnectionString")]
    [InlineData("ConnectionStrings:Orders")]
    [InlineData("Api:Url:0")]
    public void Endpoint_keys_are_matched_by_their_ending(string key)
    {
        Assert.True(KeyRules.IsEndpointKey(key.Split(':')));
    }

    [Theory]
    [InlineData("TermsOfServiceLink")]
    [InlineData("UrlPrefix")]
    [InlineData("Hosting")]
    [InlineData("Name")]
    [InlineData("ServerTimeout")]
    [InlineData("Url:Description")]
    [InlineData("0")]
    public void Other_keys_are_not_endpoint_keys(string key)
    {
        Assert.False(KeyRules.IsEndpointKey(key.Split(':')));
    }

    [Theory]
    [InlineData("Kestrel:Endpoints:Http:Url")]
    [InlineData("kestrel:Url")]
    [InlineData("Urls")]
    [InlineData("Server:Urls")]
    [InlineData("ApplicationUrl")]
    [InlineData("AllowedHosts")]
    [InlineData("AllowedOrigins:0")]
    [InlineData("Security:Origins:1")]
    [InlineData("Cors:PolicyUrl")]
    [InlineData("MyCorsSettings:Sites:0")]
    [InlineData("$schema")]
    public void Inbound_and_metadata_keys_are_never_reported(string key)
    {
        Assert.Empty(Recognize(key, "https://app.invalid"));
    }

    [Theory]
    [InlineData("CallbackUrls:0")]
    [InlineData("OriginServerUrl")]
    [InlineData("Runtime:Url")]
    public void Similar_looking_keys_are_still_reported(string key)
    {
        Assert.Single(Recognize(key, "https://app.invalid"));
    }

    [Theory]
    [InlineData("xmlns")]
    [InlineData("configuration/xmlns:xdt")]
    [InlineData("xsi:schemaLocation")]
    [InlineData("runtime/assemblyBinding/href")]
    [InlineData("configSections/section/type")]
    public void Xml_metadata_is_never_reported(string key)
    {
        Assert.Empty(ValueRecognizer.Recognize(new ConfigEntry(key.Split('/'), '/', "http://schemas.invalid/v1", 1, 1)));
    }

    [Theory]
    [InlineData("Server=db.invalid;Database=Orders")]
    [InlineData("Data Source=db.invalid,1433;Initial Catalog=Orders;")]
    [InlineData("Addr=db.invalid;Uid=app")]
    [InlineData("Address=db.invalid;Uid=app")]
    [InlineData("Network Address=db.invalid;Uid=app")]
    [InlineData("Host=db.invalid;Port=5432")]
    [InlineData("AccountEndpoint=https://docs.invalid:443/;AccountKey=abc")]
    [InlineData("DefaultEndpointsProtocol=https;AccountName=shopfiles;AccountKey=abc")]
    [InlineData("Endpoint=sb://bus.invalid/;SharedAccessKeyName=x")]
    [InlineData("BlobEndpoint=https://blobs.invalid/;SharedAccessSignature=x")]
    [InlineData("server = db.invalid ; password = 'a;b'")]
    public void Connection_strings_are_recognised_under_any_key(string value)
    {
        AssertSingle("Setting", value, "connection_string");
    }

    [Theory]
    [InlineData("Database=Orders;Uid=app")]
    [InlineData("Data Source=app.db")]
    [InlineData("Data Source=:memory:")]
    [InlineData("Data Source=C:\\data\\app.sqlite;Version=3")]
    [InlineData("Data Source=./app.dat")]
    [InlineData("Data Source=/var/lib/app.dat")]
    [InlineData("Data Source=|DataDirectory|\\app.mdf")]
    [InlineData("color=red;size=large")]
    public void Strings_without_a_remote_data_source_are_not_reported(string value)
    {
        Assert.Empty(Recognize("ConnectionStrings:Db", value));
    }

    [Theory]
    [InlineData("cache.invalid:6379,password=x,ssl=true", 1)]
    [InlineData("cache.invalid,abortConnect=false", 1)]
    [InlineData("a.invalid:6379,b.invalid:6379,connectTimeout=100", 2)]
    [InlineData("cache:6379,defaultDatabase=1", 1)]
    public void A_cache_connection_string_gives_one_finding_per_entry(string value, int count)
    {
        var endpoints = Recognize("Redis:ConnectionString", value);

        Assert.Equal(count, endpoints.Count);
        Assert.All(endpoints, e => Assert.Equal(("connection_string", "confirmed"), (e.Kind, e.Status)));
    }

    [Theory]
    [InlineData("Setting", "cache.invalid:6379,password=x")]
    [InlineData("Redis:ConnectionString", "red,size=large")]
    [InlineData("Redis:ConnectionString", "some words, more=words")]
    public void A_cache_connection_string_needs_an_endpoint_key_and_a_port_or_known_option(string key, string value)
    {
        Assert.Empty(Recognize(key, value));
    }

    [Theory]
    [InlineData("\\\\files.invalid\\share\\folder")]
    [InlineData("s3://bucket.invalid/key")]
    [InlineData("gs://bucket/key")]
    [InlineData("abfs://container@account.invalid/x")]
    [InlineData("abfss://container@account.invalid/x")]
    [InlineData("wasb://container@account.invalid/x")]
    [InlineData("wasbs://container@account.invalid/x")]
    [InlineData("https://shop.blob.core.windows.net/files")]
    [InlineData("https://shop.queue.core.windows.net/q")]
    [InlineData("https://shop.table.core.windows.net/t")]
    [InlineData("https://shop.file.core.windows.net/f")]
    public void Storage_endpoints_are_recognised(string value)
    {
        AssertSingle("Setting", value, "storage_endpoint");
    }

    [Fact]
    public void A_look_alike_storage_host_is_an_ordinary_web_address()
    {
        AssertSingle("Url", "https://blob.core.windows.net.example.invalid/x", "web_address");
    }

    [Theory]
    [InlineData("Kafka:Broker", "k.invalid:9092", 1)]
    [InlineData("Kafka:Brokers", "k1.invalid:9092, k2.invalid:9092", 2)]
    [InlineData("Kafka:BootstrapServers", "k1:9092,k2:9092,k3:9092", 3)]
    [InlineData("Kafka:Brokers:1", "k2:9092", 1)]
    public void Broker_lists_give_one_finding_each(string key, string value, int count)
    {
        var endpoints = Recognize(key, value);

        Assert.Equal(count, endpoints.Count);
        Assert.All(endpoints, e => Assert.Equal("broker_address", e.Kind));
    }

    [Theory]
    [InlineData("http://api.invalid")]
    [InlineData("https://api.invalid:8443/v1?x=1")]
    [InlineData("ws://api.invalid/socket")]
    [InlineData("WSS://api.invalid")]
    public void Web_addresses_are_confirmed_under_an_endpoint_key_and_inferred_elsewhere(string value)
    {
        AssertSingle("Api:BaseUrl", value, "web_address");
        AssertSingle("Api:HelpLink", value, "web_address", "inferred");
    }

    [Fact]
    public void A_list_of_web_addresses_gives_one_finding_each()
    {
        Assert.Equal(2, Recognize("Url", "https://a.invalid;https://b.invalid").Count);
        Assert.Equal(2, Recognize("Url", "https://a.invalid, https://b.invalid").Count);
        Assert.Single(Recognize("Url", "https://a.invalid/?ids=1,2"));
    }

    [Theory]
    [InlineData("amqp")]
    [InlineData("amqps")]
    [InlineData("kafka")]
    [InlineData("mqtt")]
    [InlineData("mqtts")]
    [InlineData("nats")]
    [InlineData("redis")]
    [InlineData("rediss")]
    [InlineData("mongodb")]
    [InlineData("mongodb+srv")]
    [InlineData("postgres")]
    [InlineData("postgresql")]
    [InlineData("mysql")]
    [InlineData("sqlserver")]
    [InlineData("ftp")]
    [InlineData("ftps")]
    [InlineData("sftp")]
    [InlineData("smtp")]
    [InlineData("smtps")]
    [InlineData("ldap")]
    [InlineData("ldaps")]
    [InlineData("tcp")]
    [InlineData("net.tcp")]
    public void Service_uris_are_recognised_by_scheme(string scheme)
    {
        AssertSingle("Setting", $"{scheme}://user:pw@svc.invalid:1234/path", "service_uri");
    }

    [Fact]
    public void A_multi_host_service_uri_is_one_finding()
    {
        AssertSingle("Setting", "mongodb://a.invalid:27017,b.invalid:27017/db", "service_uri");
    }

    [Theory]
    [InlineData("Smtp:Host", "smtp.invalid")]
    [InlineData("Smtp:Host", "smtp.invalid:25")]
    [InlineData("Smtp:HostName", "mailer")]
    [InlineData("Db:Server", "sqlbox")]
    [InlineData("Api:Address", "10.1.2.3")]
    [InlineData("Api:Address", "[2001:db8::1]:443")]
    [InlineData("Api:Url", "localhost")]
    [InlineData("Api:Url", "gateway:8080")]
    [InlineData("Api:Endpoint", "api.invalid")]
    public void Host_and_port_values_are_recognised_under_endpoint_keys(string key, string value)
    {
        AssertSingle(key, value, "host_port");
    }

    [Theory]
    [InlineData("Smtp:From", "smtp.invalid")]
    [InlineData("Api:Url", "mailer")]
    [InlineData("Api:Address", "42 High Street")]
    [InlineData("Api:Host", "gateway:99999")]
    [InlineData("Api:Host", "{0}")]
    public void Other_values_are_not_hosts(string key, string value)
    {
        Assert.Empty(Recognize(key, value));
    }

    [Theory]
    [InlineData("C:\\logs\\app")]
    [InlineData("D:/data")]
    [InlineData("/var/lib/app")]
    [InlineData("file:///etc/app.json")]
    [InlineData("file://server.invalid/share")]
    [InlineData("api/v1/orders")]
    [InlineData("./local")]
    [InlineData("../up")]
    [InlineData("~/home")]
    [InlineData("1.4.2")]
    [InlineData("10.0.19041.1")]
    [InlineData("2.0.0-preview.1")]
    [InlineData("true")]
    [InlineData("False")]
    [InlineData("42")]
    [InlineData("-3.5")]
    [InlineData("00:00:30")]
    [InlineData("")]
    [InlineData("   ")]
    [InlineData("Information")]
    public void Ordinary_values_are_never_reported(string value)
    {
        Assert.Empty(Recognize("Api:Url", value));
        Assert.Empty(Recognize("Api:Host", value.Length > 0 && value.All(char.IsLetter) ? "-" : value));
    }

    [Theory]
    [InlineData("Url", "http://localhost:5000")]
    [InlineData("Url", "http://api.localhost")]
    [InlineData("Url", "http://127.0.0.1")]
    [InlineData("Url", "http://127.200.1.9:80/x")]
    [InlineData("Url", "http://[::1]:8080")]
    [InlineData("Url", "http://host.docker.internal")]
    [InlineData("Host", "localhost:6379")]
    [InlineData("Db", "Server=.;Database=x")]
    [InlineData("Db", "Server=.\\SQLEXPRESS;Database=x")]
    [InlineData("Db", "Server=(local);Database=x")]
    [InlineData("Db", "Server=(localdb)\\MSSQLLocalDB;Database=x")]
    [InlineData("Db", "Server=tcp:localhost,1433;Database=x")]
    [InlineData("Db", "AccountEndpoint=https://localhost:8081/;AccountKey=x")]
    [InlineData("Setting", "redis://localhost:6379")]
    public void Local_destinations_are_marked_local(string key, string value)
    {
        Assert.True(Assert.Single(Recognize(key, value)).IsLocal);
    }

    [Theory]
    [InlineData("Url", "http://localhost.example.invalid")]
    [InlineData("Url", "http://128.0.0.1")]
    [InlineData("Host", "127.example.invalid")]
    [InlineData("Db", "Server=db.invalid;Database=localhost")]
    public void Remote_destinations_are_not_marked_local(string key, string value)
    {
        Assert.False(Assert.Single(Recognize(key, value)).IsLocal);
    }
}
