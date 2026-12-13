using System.Text.Json.Nodes;
using OutboundLens.Analyzer.Tests.Shared;

namespace OutboundLens.Analyzer.IntegrationTests;

/// <summary>
/// The published analyzer over samples/shop-demo, the repository a new user opens first (Feature 10, spec
/// FR-020): it must scan without failure and show every kind of result.
/// </summary>
public sealed class SampleScanTests
{
    private static readonly Lazy<ScanRunner.Scan> _scan =
        new(() => ScanRunner.Run([Path.Combine(RepoPaths.Root, "samples", "shop-demo")], method: ScanRunner.WorkspaceMethod));

    private static ScanRunner.Scan Scan => _scan.Value;

    private static string Text(JsonNode node, string name) => (string)node[name]!;

    [Fact]
    public void It_scans_to_the_end_with_nothing_that_could_not_be_analysed()
    {
        Assert.Equal("complete", Text(Scan.Summary, "state"));
        Assert.Empty(Scan.Diagnostics.Select(d => d.ToJsonString()));
    }

    [Fact]
    public void It_has_three_applications()
    {
        Assert.Equal(["Shop.Api", "Shop.Functions", "Shop.Worker"], Scan.Applications.Select(a => Text(a, "name")).Order(StringComparer.Ordinal));
    }

    [Theory]
    [InlineData("http-api")]
    [InlineData("database")]
    [InlineData("messaging")]
    [InlineData("cache")]
    [InlineData("storage")]
    public void It_has_a_dependency_in_every_category(string category)
    {
        Assert.Contains(Scan.Dependencies, d => Text(d, "category") == category);
    }

    [Fact]
    public void It_has_a_dependency_that_two_applications_use()
    {
        Assert.Contains(
            Scan.Attributions.GroupBy(a => Text(a, "dependencyId")),
            group => group.Select(a => Text(a, "applicationId")).Distinct().Count() >= 2);
    }

    [Fact]
    public void It_has_a_project_that_needs_review()
    {
        Assert.NotEmpty(Scan.ReviewProjects);
    }
}
