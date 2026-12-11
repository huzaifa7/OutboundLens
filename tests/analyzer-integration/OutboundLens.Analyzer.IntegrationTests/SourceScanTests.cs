using System.Text.Json.Nodes;
using OutboundLens.Analyzer.Tests.Shared;

namespace OutboundLens.Analyzer.IntegrationTests;

/// <summary>The real process over the source fixture gives exactly the expected references.</summary>
public sealed class SourceScanTests
{
    private static readonly string[] _compared =
        ["filePath", "line", "patternId", "category", "status", "literalType", "maskedValue", "member", "reference"];

    private static ScanRunner.Scan Scan() => ScanRunner.Run([ScanRunner.SourceFixtureRoot], method: ScanRunner.WorkspaceMethod);

    private static string Row(JsonObject row) => string.Join(" | ", _compared.Select(name => $"{name}={row[name]}"));

    /// <summary>The parts of a finding the expected file states, flattened the same way.</summary>
    private static JsonObject Flatten(JsonObject finding)
    {
        var member = string.Join('.', new[] { (string?)finding["containingType"], (string?)finding["containingMember"] }.OfType<string>());
        var row = new JsonObject
        {
            ["filePath"] = finding["location"]!["filePath"]!.DeepClone(),
            ["line"] = finding["location"]!["line"]!.DeepClone(),
        };
        foreach (var name in new[] { "patternId", "category", "status", "literalType", "maskedValue" })
        {
            row[name] = finding[name]!.DeepClone();
        }

        if (member.Length > 0)
        {
            row["member"] = member;
        }

        if ((string?)finding["reference"]?["name"] is { } reference)
        {
            row["reference"] = reference;
        }

        return row;
    }

    [Fact]
    public void The_source_references_of_the_fixture_are_the_expected_ones()
    {
        var expected = JsonNode.Parse(File.ReadAllText(Path.Combine(ScanRunner.SourceFixtureRoot, "expected-source-findings.json")))!
            .AsArray()
            .Select(row => Row(row!.AsObject()));

        var scan = Scan();

        Assert.Equal(expected, scan.SourceFindings.Select(f => Row(Flatten(f))));
    }

    [Fact]
    public void The_output_matches_the_contract_and_its_own_counts()
    {
        var scan = Scan();

        Assert.All(
            ContractOracle.Validate("analyzer-notification", scan.Lines.SkipLast(1).ToList()),
            r => Assert.True(r.Valid, r.Errors));
        Assert.All(ContractOracle.Validate("analyzer-response", [scan.Lines[^1]]), r => Assert.True(r.Valid, r.Errors));
        Assert.Equal(scan.Findings.Count + scan.SourceFindings.Count, (int)scan.Summary["findingCount"]!);
        // The fixture holds one deliberately broken file.
        Assert.Equal("partial", (string?)scan.Summary["state"]);
        var diagnostic = Assert.Single(scan.Diagnostics);
        Assert.Equal("scan.source_syntax_errors", (string?)diagnostic["code"]);
        Assert.Equal("Secrets/Malformed.cs", (string?)diagnostic["location"]!["filePath"]);
        Assert.True((int)scan.Summary["sourceFilesFound"]! > 0);
    }

    [Fact]
    public void Ten_scans_give_the_same_findings_groups_and_order()
    {
        static List<string> Stable(ScanRunner.Scan scan) => [.. scan.SourceFindings.Select(f => f.ToJsonString())];

        var first = Stable(Scan());

        Assert.All(Enumerable.Range(0, 9), _ => Assert.Equal(first, Stable(Scan())));
    }

    [Fact]
    public void Repeated_references_are_one_dependency_and_every_occurrence_is_kept()
    {
        var scan = Scan();
        var dependencyOf = scan.Attributions.Concat(scan.Unassigned)
            .SelectMany(r => r["findingIds"]!.AsArray().Select(id => (Finding: (string)id!, Dependency: (string)r["dependencyId"]!)))
            .DistinctBy(link => link.Finding)
            .ToDictionary(link => link.Finding, link => link.Dependency);

        var groups = scan.SourceFindings
            .Where(f => ((string)f["location"]!["filePath"]!).StartsWith("Repeats/", StringComparison.Ordinal))
            .GroupBy(f => dependencyOf[(string)f["id"]!])
            .Select(g => string.Join(' ', g.Select(f => $"{((string)f["location"]!["filePath"]!)[8..]}:{f["location"]!["line"]}")));

        // These files are in no project, so a name read in one (lines 17 and 14) is not the same name in the other.
        Assert.Equal(
            [
                "First.cs:13 First.cs:14 Second.cs:12",
                "First.cs:15 Second.cs:13",
                "First.cs:16",
                "First.cs:17",
                "First.cs:18",
                "Second.cs:14",
                "Second.cs:15",
            ],
            groups);
    }
}
