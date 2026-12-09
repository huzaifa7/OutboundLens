using System.Text.Json;
using OutboundLens.Analyzer.Configuration.Masking;
using OutboundLens.Analyzer.Configuration.Parsing;
using OutboundLens.Analyzer.Configuration.Recognition;
using OutboundLens.Analyzer.Core.Protocol;
using OutboundLens.Analyzer.Tests.Shared;

namespace OutboundLens.Analyzer.UnitTests.Configuration;

/// <summary>The one place a finding is created: nothing raw may come out of it.</summary>
public sealed class FindingFactoryTests
{
    private const string Secret = "CANARYsecret123456789abcdef";

    private static readonly FindingSource _source = new(0, "src/Api/appsettings.json", null, false);

    private static ConfigurationFinding Create(string[] key, string value, FindingSource? source = null, int endpointIndex = 0, int line = 4) =>
        FindingFactory.Create(
            source ?? _source,
            new ConfigEntry(key, ':', value, line, 5),
            new RecognizedEndpoint("web_address", "confirmed", false, value),
            endpointIndex);

    [Fact]
    public void No_secret_in_the_value_leaves_the_factory()
    {
        var finding = Create(["OrdersApi", "BaseUrl"], $"https://user:{Secret}@orders.invalid/{Secret}?k={Secret}");

        Assert.Equal("https://***@orders.invalid/***?***", finding.MaskedValue);
        Assert.Equal("orders.invalid", finding.Label);
        Assert.Equal("OrdersApi:BaseUrl", finding.ConfigKeyPath);
        Assert.DoesNotContain(Secret, JsonSerializer.Serialize(finding, ProtocolJsonContext.Default.ConfigurationFinding), StringComparison.Ordinal);
    }

    [Fact]
    public void A_value_that_cannot_be_masked_is_unknown_and_wholly_masked()
    {
        var finding = Create(["OrdersApi", "BaseUrl"], Secret);

        Assert.Equal(("unknown", "inferred", "***", "BaseUrl"), (finding.Kind, finding.Status, finding.MaskedValue, finding.Label));
    }

    [Fact]
    public void The_label_of_an_array_item_is_the_last_named_segment()
    {
        Assert.Equal("Brokers", Create(["Kafka", "Brokers", "1"], "not a url").Label);
    }

    [Fact]
    public void The_source_details_are_copied()
    {
        var finding = Create(["Api", "Url"], "https://a.invalid", new FindingSource(2, "web/appsettings.Production.json", "Production", true));

        Assert.Equal(2, finding.WorkspaceFolder);
        Assert.Equal("web/appsettings.Production.json", finding.Location.FilePath);
        Assert.Equal(4, finding.Location.Line);
        Assert.Equal(5, finding.Location.Column);
        Assert.Equal("Production", finding.EnvironmentVariant);
        Assert.True(finding.IsGitIgnored);
        Assert.Equal("web_address", finding.Kind);
        Assert.Equal("confirmed", finding.Status);
    }

    [Fact]
    public void The_id_is_stable_and_does_not_depend_on_the_value()
    {
        var first = Create(["Api", "Url"], "https://a.invalid/one");
        var second = Create(["Api", "Url"], "https://b.invalid/two");

        Assert.Matches("^[0-9a-f]{32}$", first.Id);
        Assert.Equal(first.Id, second.Id);
    }

    [Fact]
    public void The_id_differs_by_folder_path_key_position_and_endpoint()
    {
        var ids = new[]
        {
            Create(["Api", "Url"], "v").Id,
            Create(["Api", "Url"], "v", _source with { WorkspaceFolder = 1 }).Id,
            Create(["Api", "Url"], "v", _source with { FilePath = "appsettings.json" }).Id,
            Create(["Api", "Uri"], "v").Id,
            Create(["Api", "Url"], "v", line: 9).Id,
            Create(["Api", "Url"], "v", endpointIndex: 1).Id,
        };

        Assert.Equal(ids.Length, ids.Distinct().Count());
    }

    [Theory]
    [InlineData("sk_live_4eC39HqLjWZwgvBa12")]
    [InlineData("abcdefghijklmnopqrstuvwxyzabcdef")]
    [InlineData("sk%5Flive%5F4eC39HqLjWZwgvBa12")]
    public void A_token_like_key_segment_is_masked_in_the_key_path_and_label(string segment)
    {
        var inMiddle = Create(["Tenants", segment, "Url"], "https://a.invalid");
        var atEnd = Create(["Tenants", segment], "not a url");

        Assert.Equal("Tenants:***:Url", inMiddle.ConfigKeyPath);
        Assert.Equal("Tenants:***", atEnd.ConfigKeyPath);
        Assert.Equal("***", atEnd.Label);
    }

    [Theory]
    [InlineData("Smtp2")]
    [InlineData("PaymentGatewayBaseUrl")]
    [InlineData("abcdefghij123456789")]
    public void An_ordinary_key_segment_is_kept(string segment)
    {
        Assert.Equal($"Api:{segment}", Create(["Api", segment], "v").ConfigKeyPath);
    }

    [Fact]
    public void Long_key_paths_and_labels_are_truncated_and_still_match_the_schema()
    {
        // Each segment is short, so none is masked as token-like.
        var finding = Create(Enumerable.Repeat("Section", 100).ToArray(), "v");
        var empty = Create([""], "v");

        Assert.Equal(512, finding.ConfigKeyPath.Length);
        Assert.EndsWith("…", finding.ConfigKeyPath, StringComparison.Ordinal);
        Assert.Equal("Section", finding.Label);
        var lines = new[] { finding, empty }.Select(f => JsonSerializer.Serialize(f, ProtocolJsonContext.Default.ConfigurationFinding)).ToList();
        Assert.All(ContractOracle.Validate("configuration-finding", lines), r => Assert.True(r.Valid, r.Errors));
    }
}
