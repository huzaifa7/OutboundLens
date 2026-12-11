using System.Text.Json.Nodes;

namespace OutboundLens.Analyzer.IntegrationTests;

/// <summary>
/// The published analyzer over the classification fixture: exactly the expected dependencies and evidence, and
/// every invariant of the data model.
/// </summary>
public sealed class ClassificationScanTests
{
    private static readonly Lazy<ScanRunner.Scan> _scan =
        new(() => ScanRunner.Run([ScanRunner.ClassificationFixtureRoot], method: ScanRunner.WorkspaceMethod));

    private static ScanRunner.Scan Scan => _scan.Value;

    private static string Text(JsonNode node, string name) => (string)node[name]!;

    private static IEnumerable<string> FindingIds(JsonObject record) => record["findingIds"]!.AsArray().Select(id => (string)id!);

    private static bool IsMatched(JsonObject record) => record["matchedBySettingName"] is not null;

    private static Dictionary<string, JsonObject> FindingsById =>
        Scan.Findings.Concat(Scan.SourceFindings).ToDictionary(f => Text(f, "id"));

    /// <summary>Each dependency in the order sent, written as the expected file writes it.</summary>
    internal static IReadOnlyList<string> Describe(ScanRunner.Scan scan)
    {
        var applications = scan.Applications.ToDictionary(a => Text(a, "id"), a => Text(a, "name"));
        var findings = scan.Findings.Concat(scan.SourceFindings).ToDictionary(f => Text(f, "id"));
        string Name(string id)
        {
            var finding = findings[id];
            var location = finding["location"]!;
            return finding["configKeyPath"] is { } key
                ? $"{Text(location, "filePath")} {(string)key!}"
                : $"{Text(location, "filePath")}:{(int)location["line"]!}";
        }

        return
        [
            .. scan.Dependencies.Select(d =>
            {
                var id = Text(d, "id");
                var evidence = scan.Attributions.Where(a => Text(a, "dependencyId") == id)
                    .SelectMany(a => FindingIds(a)
                        .Select(f => $"{applications[Text(a, "applicationId")]}: {Name(f)}{(IsMatched(a) ? " (matched)" : string.Empty)}"))
                    .Concat(scan.Unassigned.Where(u => Text(u, "dependencyId") == id)
                        .SelectMany(u => FindingIds(u).Select(f => $"{Text(u, "reason")}: {Name(f)}")))
                    .Order(StringComparer.Ordinal);
                return Line(d, evidence);
            }),
        ];
    }

    private static string Line(JsonNode dependency, IEnumerable<string> evidence) =>
        $"{Text(dependency, "category")} {Text(dependency, "status")} {(string?)dependency["product"]} | {string.Join("; ", evidence)}";

    [Fact]
    public void The_fixture_gives_exactly_the_expected_dependencies_in_order()
    {
        var expected = JsonNode.Parse(File.ReadAllText(Path.Combine(ScanRunner.ClassificationFixtureRoot, "expected-dependencies.json")))!
            ["dependencies"]!.AsArray()
            .Select(d => Line(d!, d!["evidence"]!.AsArray().Select(e => (string)e!)));

        Assert.Equal(expected, Describe(Scan));
        Assert.Equal("complete", Text(Scan.Summary, "state"));
    }

    /// <summary>SC-005: the same categories, products, groups, identifiers and order every time.</summary>
    [Fact]
    public void Ten_scans_give_identical_dependencies_and_relationships()
    {
        static List<string> Everything(ScanRunner.Scan scan) =>
            [.. scan.Dependencies.Concat(scan.Attributions).Concat(scan.Unassigned).Select(r => r.ToJsonString())];

        var first = Everything(Scan);

        Assert.All(Enumerable.Range(0, 9), _ =>
            Assert.Equal(first, Everything(ScanRunner.Run([ScanRunner.ClassificationFixtureRoot], method: ScanRunner.WorkspaceMethod))));
    }

    [Fact]
    public void Every_finding_is_attributed_or_unassigned_and_never_both()
    {
        var attributed = Scan.Attributions.SelectMany(FindingIds).ToHashSet();
        var unassigned = Scan.Unassigned.SelectMany(FindingIds).ToList();

        Assert.Equal(unassigned.Count, unassigned.Distinct().Count());
        Assert.Empty(attributed.Intersect(unassigned));
        Assert.Equal(FindingsById.Keys.Order(), attributed.Concat(unassigned).Order());
    }

    [Fact]
    public void Within_one_application_only_a_matched_finding_is_on_more_than_one_dependency()
    {
        var links = Scan.Attributions
            .SelectMany(a => FindingIds(a).Select(f => (Application: Text(a, "applicationId"), Finding: f, Matched: IsMatched(a))));

        Assert.All(links.GroupBy(l => (l.Application, l.Finding)), group =>
            Assert.True(group.Count() == 1 || group.All(l => l.Matched)));
    }

    [Fact]
    public void A_matched_finding_is_unresolved_code_beside_a_declaration_of_the_same_application()
    {
        var findings = FindingsById;

        Assert.Contains(Scan.Attributions, IsMatched);
        Assert.All(Scan.Attributions.Where(IsMatched), record =>
        {
            Assert.All(FindingIds(record), id =>
            {
                Assert.NotNull(findings[id]["patternId"]);
                Assert.Equal("unresolved", Text(findings[id], "status"));
            });
            Assert.Contains(Scan.Attributions, other =>
                !IsMatched(other)
                && Text(other, "applicationId") == Text(record, "applicationId")
                && Text(other, "dependencyId") == Text(record, "dependencyId")
                && FindingIds(other).Any(id => findings[id]["configKeyPath"] is not null));
        });
    }

    [Fact]
    public void Every_dependency_has_an_identifier_of_its_own_and_evidence_that_is_not_matched()
    {
        var ids = Scan.Dependencies.Select(d => Text(d, "id")).ToList();
        var unmatched = Scan.Attributions.Where(a => !IsMatched(a)).Concat(Scan.Unassigned).Select(r => Text(r, "dependencyId")).ToHashSet();

        Assert.Equal(ids.Count, ids.Distinct().Count());
        Assert.All(ids, id => Assert.Contains(id, unmatched));
    }
}
