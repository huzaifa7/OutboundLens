using System.Text.Json.Nodes;
using OutboundLens.Analyzer.Tests.Shared;

namespace OutboundLens.Analyzer.IntegrationTests;

/// <summary>The real analyzer on the configuration-discovery fixture (SC-001, SC-002, FR-015).</summary>
public sealed class ConfigurationScanTests
{
    private static readonly Lazy<ScanRunner.Scan> _scan = new(() => ScanRunner.Run([ScanRunner.FixtureRoot]));

    private static string Describe(JsonObject finding, string file, int line, string keyPath) =>
        string.Join(
            '|',
            file,
            line,
            keyPath,
            (string?)finding["kind"],
            (string?)finding["status"],
            (bool?)finding["isLocal"],
            (string?)finding["environmentVariant"],
            (string?)finding["maskedValue"]);

    [Fact]
    public void Every_expected_dependency_is_found_and_nothing_else()
    {
        var expected = JsonNode.Parse(File.ReadAllText(Path.Combine(ScanRunner.FixtureRoot, "expected-findings.json")))!
            .AsArray()
            .Select(e => e!.AsObject())
            .Select(e => Describe(e, (string)e["file"]!, (int)e["line"]!, (string)e["keyPath"]!));

        var actual = _scan.Value.Findings
            .Select(f => Describe(f, (string)f["location"]!["filePath"]!, (int)f["location"]!["line"]!, (string)f["configKeyPath"]!));

        Assert.Equal(expected, actual);
    }

    [Fact]
    public void Every_line_matches_its_schema_and_the_counts_add_up()
    {
        var scan = _scan.Value;

        var notifications = scan.Lines.SkipLast(1).ToList();
        Assert.NotEmpty(notifications);
        Assert.All(ContractOracle.Validate("analyzer-notification", notifications), r => Assert.True(r.Valid, r.Errors));
        Assert.All(ContractOracle.Validate("analyzer-response", [scan.Lines[^1]]), r => Assert.True(r.Valid, r.Errors));
        Assert.Equal(scan.Findings.Count, (int)scan.Summary["findingCount"]!);
        Assert.Equal(scan.Diagnostics.Count, (int)scan.Summary["diagnosticCount"]!);
        // The fixture holds one deliberately broken file.
        Assert.Equal("partial", (string?)scan.Summary["state"]);
        Assert.Equal(1, (int)scan.Summary["filesFailed"]!);
        Assert.Equal((int)scan.Summary["configFilesFound"]!, (int)scan.Summary["filesAnalysed"]! + 1);
        var diagnostic = Assert.Single(scan.Diagnostics);
        Assert.Equal("scan.file_malformed", (string?)diagnostic["code"]);
        Assert.Equal("appsettings.Broken.json", (string?)diagnostic["location"]!["filePath"]);
    }

    [Fact]
    public void Two_scans_of_unchanged_files_give_identical_findings()
    {
        var again = ScanRunner.Run([ScanRunner.FixtureRoot]);

        Assert.Equal(_scan.Value.Findings.Select(f => f.ToJsonString()), again.Findings.Select(f => f.ToJsonString()));
    }

    [Fact]
    public void Each_workspace_folder_is_reported_with_its_index()
    {
        var api = Path.Combine(ScanRunner.FixtureRoot, "src", "Api");

        var scan = ScanRunner.Run([api, api]);

        Assert.Equal([0, 0, 0, 1, 1, 1], scan.Findings.Select(f => (int)f["workspaceFolder"]!));
        Assert.Equal(6, scan.Findings.Select(f => (string)f["id"]!).Distinct().Count());
    }

    [Fact]
    public void Stderr_never_names_the_folder_a_file_or_a_key()
    {
        var stderr = _scan.Value.Stderr;

        Assert.DoesNotContain("config-discovery", stderr, StringComparison.OrdinalIgnoreCase);
        Assert.DoesNotContain("appsettings", stderr, StringComparison.OrdinalIgnoreCase);
        Assert.DoesNotContain("OrdersApi", stderr, StringComparison.Ordinal);
        Assert.DoesNotContain(".invalid", stderr, StringComparison.Ordinal);
    }
}
