using System.Text.Json;
using System.Text.Json.Nodes;
using OutboundLens.Analyzer.Tests.Shared;

namespace OutboundLens.Analyzer.IntegrationTests;

/// <summary>
/// Keeps the scan results that the Webview's graph tests use equal to what the published analyzer finds in the
/// fixtures (Feature 5, SC-001 and SC-002). Set OUTBOUNDLENS_UPDATE_RECORDINGS=1 to write them again.
/// </summary>
public sealed class GraphFixtureTests
{
    private static readonly string[] _records =
        ["findings", "sourceFindings", "applications", "reviewProjects", "dependencies", "attributions", "unassigned", "diagnostics"];

    private static readonly JsonSerializerOptions _indented = new() { WriteIndented = true, NewLine = "\n" };

    private static JsonObject Results(string fixture)
    {
        var scan = ScanRunner.Run(
            [Path.Combine(RepoPaths.Root, "tests", "fixtures", fixture)],
            method: ScanRunner.WorkspaceMethod);
        var results = new JsonObject { ["reset"] = true };
        foreach (var name in _records)
        {
            var items = scan.Notifications
                .Where(n => n["batch"] is not null)
                .SelectMany(n => n["batch"]![name]?.AsArray() ?? [])
                .Select(item => item!.DeepClone());
            results[name] = new JsonArray([.. items]);
        }

        results["folderNames"] = new JsonArray(fixture);
        return results;
    }

    [Theory]
    [InlineData("classification")]
    [InlineData("attribution")]
    public void The_recorded_results_are_what_a_scan_of_the_fixture_gives(string fixture)
    {
        var path = Path.Combine(RepoPaths.Root, "tests", "webview-unit", "recorded", $"{fixture}.json");
        var results = Results(fixture);

        if (Environment.GetEnvironmentVariable("OUTBOUNDLENS_UPDATE_RECORDINGS") == "1")
        {
            Directory.CreateDirectory(Path.GetDirectoryName(path)!);
            File.WriteAllText(path, results.ToJsonString(_indented) + "\n");
        }

        Assert.True(File.Exists(path), $"No recording at {path}; run this test with OUTBOUNDLENS_UPDATE_RECORDINGS=1.");
        Assert.True(
            JsonNode.DeepEquals(JsonNode.Parse(File.ReadAllText(path)), results),
            $"{fixture}.json is out of date; run this test with OUTBOUNDLENS_UPDATE_RECORDINGS=1 and review the change.");
        Assert.DoesNotContain("OUTBOUNDLENS_CANARY", results.ToJsonString(), StringComparison.Ordinal);
    }
}
