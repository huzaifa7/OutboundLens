namespace OutboundLens.Analyzer.UnitTests.Source;

/// <summary>Address literals no catalogued API uses (FR-009; source-discovery-rules.md section 5).</summary>
public sealed class NamedLiteralTests
{
    [Theory]
    [InlineData("class A { const string OrdersUrl = \"https://orders.invalid\"; }")]
    [InlineData("class A { static readonly string _ordersEndpoint = \"https://orders.invalid\"; }")]
    [InlineData("class A { public string BaseAddress { get; set; } = \"https://orders.invalid\"; }")]
    [InlineData("class A { public string ServiceUri => \"https://orders.invalid\"; }")]
    [InlineData("var apiUrl = \"https://orders.invalid\";")]
    [InlineData("class A { void M(string url = \"https://orders.invalid\") { } }")]
    [InlineData("options.CallbackUrl = \"https://orders.invalid\";")]
    [InlineData("var o = new Options { Endpoint = \"https://orders.invalid\" };")]
    [InlineData("class A { Uri ServiceUri = new Uri(\"https://orders.invalid\"); }")]
    public void A_literal_assigned_to_an_endpoint_like_name_is_inferred(string code)
    {
        var finding = Assert.Single(SourceHarness.Find(code));

        Assert.Equal("literal.named", finding.PatternId);
        Assert.Equal("Named value", finding.Api);
        Assert.Equal("inferred", finding.Status);
        Assert.Equal("web_address", finding.LiteralType);
        Assert.Equal("http-api", finding.Category);
        Assert.Equal("https://orders.invalid", finding.MaskedValue);
    }

    [Theory]
    [InlineData("OrdersUrl", "https://acct.blob.core.windows.net/box", "storage")]
    [InlineData("BrokerUrl", "amqp://rabbit.invalid", "messaging")]
    [InlineData("KafkaBrokers", "kafka.invalid:9092", "messaging")]
    [InlineData("EventsUrl", "nats://nats.invalid", "messaging")]
    [InlineData("CacheUrl", "redis://cache.invalid", "cache")]
    [InlineData("CacheConnectionString", "cache.invalid:6379,ssl=true", "cache")]
    [InlineData("DatabaseUrl", "postgres://db.invalid/orders", "database")]
    [InlineData("DatabaseUrl", "mongodb://db.invalid/orders", "database")]
    [InlineData("DatabaseConnectionString", "Server=db.invalid;Database=Orders", "other")]
    [InlineData("MailServer", "smtp.invalid:25", "other")]
    public void The_category_follows_the_kind_of_address(string name, string value, string category) =>
        Assert.Equal(category, Assert.Single(SourceHarness.Find($"var {name} = \"{value}\";")).Category);

    [Theory]
    [InlineData("var greeting = \"https://orders.invalid\";")]
    [InlineData("var ordersUrl = \"api/orders\";")]
    [InlineData("var ordersUrl = \"/orders\";")]
    [InlineData("var filePath = \"C:\\\\data\\\\orders.db\";")]
    [InlineData("var urls = \"http://localhost:5000\";")]
    [InlineData("var applicationUrl = \"https://localhost:5001\";")]
    [InlineData("var corsOrigins = \"https://app.invalid\";")]
    [InlineData("const string SchemaUri = \"http://schemas.microsoft.com/office\";")]
    [InlineData("const string XmlNamespaceUri = \"http://www.w3.org/2001/XMLSchema\";")]
    [InlineData("var ordersUrl = Build();")]
    [InlineData("var ordersUrl = $\"{scheme}://{host}\";")]
    [InlineData("[Obsolete(\"x\", UrlFormat = \"https://orders.invalid\")] class A { }")]
    public void Anything_else_is_not_reported(string code) => Assert.Empty(SourceHarness.Find(code));

    [Fact]
    public void A_literal_a_pattern_uses_is_not_reported_again()
    {
        var findings = SourceHarness.Find("""
            using System;
            using System.Net.Http;

            var ordersUrl = "https://orders.invalid";
            var client = new HttpClient { BaseAddress = new Uri(ordersUrl) };
            """);

        Assert.Equal("http.baseAddress", Assert.Single(findings).PatternId);
    }

    [Fact]
    public void A_constant_used_by_a_pattern_in_another_file_is_not_reported_again()
    {
        using var harness = new SourceHarness();
        harness
            .Add("A.cs", "static class Endpoints { public const string OrdersUrl = \"https://orders.invalid\"; }")
            .Add("Z.cs", """
                using System.Net.Http;
                class Z { async void M(HttpClient c) => await c.GetAsync(Endpoints.OrdersUrl); }
                """)
            .Scan();

        Assert.Equal("http.request", Assert.Single(harness.Findings).PatternId);
    }
}
