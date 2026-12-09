namespace OutboundLens.Analyzer.UnitTests.Configuration;

/// <summary>Discovery rules section 6: connection strings are masked by an allow-list.</summary>
public sealed class ConnectionStringMaskingTests
{
    private const string Key = "ConnectionStrings:Db";

    private static string Mask(string value) => Masked.Value(value, Key);

    [Theory]
    [InlineData("Server")]
    [InlineData("Data Source")]
    [InlineData("Addr")]
    [InlineData("Address")]
    [InlineData("Network Address")]
    [InlineData("Host")]
    [InlineData("server")]
    public void The_server_stays_readable(string name)
    {
        Assert.Equal($"{name}=db.invalid;Password=***", Mask($"{name}=db.invalid;Password=hunter2"));
    }

    [Fact]
    public void Server_database_and_port_stay_readable()
    {
        Assert.Equal(
            "Server=tcp:db.invalid,1433;Initial Catalog=Orders;Port=1433;Database=Orders",
            Mask("Server=tcp:db.invalid,1433;Initial Catalog=Orders;Port=1433;Database=Orders;"));
    }

    [Theory]
    [InlineData("Password")]
    [InlineData("Pwd")]
    [InlineData("User Id")]
    [InlineData("Uid")]
    [InlineData("Username")]
    [InlineData("User")]
    [InlineData("AccountKey")]
    [InlineData("SharedAccessKey")]
    [InlineData("SharedAccessKeyName")]
    [InlineData("SharedAccessSignature")]
    [InlineData("Access Token")]
    [InlineData("Client Secret")]
    [InlineData("SomethingNobodyHasHeardOf")]
    [InlineData("Application Name")]
    [InlineData("Integrated Security")]
    public void Every_other_value_is_masked_including_user_names(string name)
    {
        Assert.Equal($"Server=db.invalid;{name}=***", Mask($"Server=db.invalid;{name}=CANARY-value"));
    }

    [Theory]
    [InlineData("Server=db.invalid;Password='pa;ss=CANARY'", "Server=db.invalid;Password=***")]
    [InlineData("Server=db.invalid;Password=\"pa;ss\"\"CANARY\"", "Server=db.invalid;Password=***")]
    [InlineData("Server=db.invalid;Password={pa;ss}", "Server=db.invalid;Password=***")]
    public void A_semicolon_inside_quotes_does_not_split_a_secret(string value, string expected)
    {
        Assert.Equal(expected, Mask(value));
    }

    [Theory]
    [InlineData(
        "AccountEndpoint=https://docs.invalid:443/;AccountKey=CANARY",
        "AccountEndpoint=https://docs.invalid:443/;AccountKey=***")]
    [InlineData(
        "BlobEndpoint=https://CANARY:pw@blobs.invalid/c?sig=CANARY;SharedAccessSignature=CANARY",
        "BlobEndpoint=https://***@blobs.invalid/c?***;SharedAccessSignature=***")]
    [InlineData(
        "Endpoint=sb://bus.invalid/;SharedAccessKeyName=root;SharedAccessKey=CANARY;EntityPath=orders",
        "Endpoint=sb://bus.invalid/;SharedAccessKeyName=***;SharedAccessKey=***;EntityPath=orders")]
    [InlineData(
        "DefaultEndpointsProtocol=https;AccountName=shopfiles;AccountKey=CANARY",
        "DefaultEndpointsProtocol=***;AccountName=shopfiles;AccountKey=***")]
    public void Address_fields_are_masked_as_addresses(string value, string expected)
    {
        Assert.Equal(expected, Mask(value));
    }

    [Theory]
    [InlineData("Server=CANARY:pw@db.invalid;Database=x", "Server=***@db.invalid;Database=x")]
    [InlineData("Host=a.invalid,CANARY:pw@b.invalid", "Host=a.invalid,***@b.invalid")]
    [InlineData("Server=db.invalid;Port=CANARY", "Server=db.invalid;Port=***")]
    [InlineData("Server=(localdb)\\MSSQLLocalDB;Database=x", "Server=(localdb)\\MSSQLLocalDB;Database=x")]
    [InlineData("Server=db.invalid\\SQLEXPRESS;Database=x", "Server=db.invalid\\SQLEXPRESS;Database=x")]
    public void Kept_fields_cannot_smuggle_credentials(string value, string expected)
    {
        Assert.Equal(expected, Mask(value));
    }

    [Theory]
    [InlineData("Server=db.invalid;Password='CANARY")]
    [InlineData("Server=db.invalid;Password=CAN;ARY")]
    [InlineData("Server=db.invalid;CANARY")]
    [InlineData("Server=db.invalid;Password=a;Password=CANARY")]
    [InlineData("Server=db.invalid;Password='a' CANARY")]
    [InlineData("Server=db.invalid;=CANARY")]
    [InlineData("Server=db.invalid;C4N+ARY/x=1")]
    public void A_string_that_cannot_be_parsed_confidently_is_masked_whole(string value)
    {
        var finding = Masked.One(Key, value);

        Assert.Equal(("unknown", "inferred", "***", "Db"), (finding.Kind, finding.Status, finding.MaskedValue, finding.Label));
    }

    [Fact]
    public void A_cache_connection_string_masks_every_option_value()
    {
        var findings = Masked.All("Redis:ConnectionString", "a.invalid:6379,b.invalid:6380,password=CANARY,ssl=true,user=CANARY");

        Assert.Equal(
            ["a.invalid:6379,password=***,ssl=***,user=***", "b.invalid:6380,password=***,ssl=***,user=***"],
            findings.Select(f => f.MaskedValue));
        Assert.Equal(["a.invalid:6379", "b.invalid:6380"], findings.Select(f => f.Label));
    }

    [Theory]
    [InlineData("a.invalid:6379,password=x,password=CANARY")]
    [InlineData("a.invalid:6379,password=x,CAN ARY=y")]
    public void A_doubtful_cache_connection_string_is_masked_whole(string value)
    {
        Assert.All(Masked.All("Redis:ConnectionString", value), f => Assert.Equal("***", f.MaskedValue));
    }
}
