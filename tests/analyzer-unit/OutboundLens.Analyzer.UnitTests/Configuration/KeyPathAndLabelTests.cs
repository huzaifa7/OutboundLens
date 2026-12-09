using System.Text.Json;
using OutboundLens.Analyzer.Core.Protocol;
using OutboundLens.Analyzer.Tests.Shared;

namespace OutboundLens.Analyzer.UnitTests.Configuration;

/// <summary>Discovery rules section 6: key paths, labels and truncation.</summary>
public sealed class KeyPathAndLabelTests
{
    [Theory]
    [InlineData("sk_live_4eC39HqLjWZwgvBa12", "***")]
    [InlineData("https://user:CANARY@a.invalid/x?k=CANARY", "https://***@a.invalid/x?***")]
    [InlineData("https://hooks.invalid/CANARY", "https://hooks.invalid/***")]
    [InlineData("\\\\files.invalid\\share\\CANARY", "\\\\files.invalid\\share\\***")]
    [InlineData("https://CANARY bad", "***")]
    [InlineData("user:CANARY@db.invalid", "***")]
    public void A_secret_used_as_a_key_name_is_masked(string segment, string shown)
    {
        var finding = Assert.Single(Masked.All(["Tenants", segment, "Url"], "https://api.invalid"));

        Assert.Equal($"Tenants:{shown}:Url", finding.ConfigKeyPath);
        Assert.DoesNotContain("CANARY", JsonSerializer.Serialize(finding, ProtocolJsonContext.Default.ConfigurationFinding), StringComparison.Ordinal);
    }

    [Theory]
    [InlineData("Setting", "Server=db.invalid;Database=Orders;Password=x", "db.invalid/Orders")]
    [InlineData("Setting", "Server=tcp:db.invalid,1433;Initial Catalog=Orders", "db.invalid,1433/Orders")]
    [InlineData("Setting", "Endpoint=sb://bus.invalid/;EntityPath=orders;SharedAccessKey=x", "bus.invalid/orders")]
    [InlineData("Setting", "AccountName=shopfiles;AccountKey=x", "shopfiles")]
    [InlineData("Api:Url", "https://user:pw@api.invalid:8443/secret/path?x=1", "api.invalid:8443")]
    [InlineData("Setting", "amqp://u:p@mq.invalid:5672/orders", "mq.invalid:5672/orders")]
    [InlineData("Setting", "mongodb://a.invalid,b.invalid/db", "a.invalid,b.invalid/db")]
    [InlineData("Db:Host", "user:pw@db.invalid:1433", "db.invalid:1433")]
    [InlineData("Setting", "\\\\files.invalid\\archive\\secret", "\\\\files.invalid\\archive")]
    [InlineData("Setting", "s3://invoices.invalid/orders/secret", "invoices.invalid/orders")]
    [InlineData("Setting", "https://shop.blob.core.windows.net/files/a/b", "shop.blob.core.windows.net/files")]
    public void A_label_is_built_only_from_the_permitted_parts(string key, string value, string label)
    {
        Assert.Equal(label, Masked.One(key, value).Label);
    }

    [Fact]
    public void A_label_never_contains_a_masked_part()
    {
        Assert.Equal("s3.invalid", Masked.One("Setting", "s3://s3.invalid/abcdefghij1234567890").Label);
    }

    [Fact]
    public void A_long_key_path_is_truncated()
    {
        var finding = Assert.Single(Masked.All([.. Enumerable.Repeat("Section", 100), "Url"], "https://api.invalid"));

        Assert.Equal(512, finding.ConfigKeyPath.Length);
        Assert.EndsWith("…", finding.ConfigKeyPath, StringComparison.Ordinal);
    }

    [Fact]
    public void Long_values_and_labels_are_truncated_after_masking_and_still_match_the_schema()
    {
        var database = string.Concat(Enumerable.Repeat("orders ", 40));
        var filler = string.Concat(Enumerable.Range(0, 400).Select(i => $";Option {(char)('a' + (i % 26))}{(char)('a' + (i / 26))}=CANARY"));
        var value = $"Server=db.invalid;Database={database};Password=CANARY{filler}";
        Assert.InRange(value.Length, 5000, 8192);

        var finding = Masked.One("ConnectionStrings:Db", value);

        Assert.Equal(1024, finding.MaskedValue.Length);
        Assert.EndsWith("…", finding.MaskedValue, StringComparison.Ordinal);
        Assert.Equal(200, finding.Label.Length);
        Assert.EndsWith("…", finding.Label, StringComparison.Ordinal);
        Assert.DoesNotContain("CANARY", finding.MaskedValue, StringComparison.Ordinal);
        var line = JsonSerializer.Serialize(finding, ProtocolJsonContext.Default.ConfigurationFinding);
        Assert.All(ContractOracle.Validate("configuration-finding", [line]), r => Assert.True(r.Valid, r.Errors));
    }
}
