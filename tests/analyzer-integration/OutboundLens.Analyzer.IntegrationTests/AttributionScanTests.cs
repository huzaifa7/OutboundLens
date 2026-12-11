using System.Text.Json.Nodes;
using OutboundLens.Analyzer.Tests.Shared;

namespace OutboundLens.Analyzer.IntegrationTests;

/// <summary>Application attribution over the reference fixture, through the published analyzer.</summary>
public sealed class AttributionScanTests
{
    private static readonly Lazy<ScanRunner.Scan> _scan =
        new(() => ScanRunner.Run([ScanRunner.AttributionFixtureRoot], method: ScanRunner.WorkspaceMethod));

    private static readonly Lazy<JsonObject> _expected = new(() =>
        JsonNode.Parse(File.ReadAllText(Path.Combine(ScanRunner.AttributionFixtureRoot, "expected-attribution.json")))!.AsObject());

    private static ScanRunner.Scan Scan => _scan.Value;

    private static string Text(JsonNode node, string name) => node[name]!.GetValue<string>();

    private static string Optional(JsonNode node, string name) => node[name]?.GetValue<string>() ?? "-";

    private static IEnumerable<JsonObject> Expected(string name) => _expected.Value[name]!.AsArray().Select(n => n!.AsObject());

    [Fact]
    public void The_applications_are_exactly_the_expected_ones()
    {
        static string Describe(JsonObject a) => $"{Text(a, "projectPath")} {Text(a, "name")} {Text(a, "kind")} {Text(a, "rule")}";

        Assert.Equal(Expected("applications").Select(Describe), Scan.Applications.Select(Describe));
        Assert.Equal(Scan.Applications.Count, Scan.Summary["applicationCount"]!.GetValue<int>());
    }

    private static List<JsonObject> AllFindings => [.. Scan.Findings, .. Scan.SourceFindings];

    private static Dictionary<string, JsonObject> FindingsById => AllFindings.ToDictionary(f => Text(f, "id"));

    private static IEnumerable<string> FindingIds(JsonObject record) => record["findingIds"]!.AsArray().Select(n => n!.GetValue<string>());

    /// <summary>The finding's file, what it names (its reference where unresolved) and its status.</summary>
    private static string Describe(JsonObject finding)
    {
        var value = Text(finding, "status") != "unresolved"
            ? Text(finding, "maskedValue")
            : Text((finding["reference"] ?? finding["references"]![0])!, "name");
        return $"{Text(finding["location"]!, "filePath")} {value} {Text(finding, "status")}";
    }

    private static string DescribeExpected(JsonObject entry) =>
        $"{Text(entry, "file")} {Text(entry, "value")} {Text(entry, "findingStatus")}";

    [Fact]
    public void Each_application_has_exactly_the_expected_findings()
    {
        var findings = FindingsById;
        var names = Scan.Applications.ToDictionary(a => Text(a, "id"), a => Text(a, "name"));
        var actual = Scan.Attributions.SelectMany(r =>
            FindingIds(r).Select(id => $"{names[Text(r, "applicationId")]} {Text(r, "via")} {Optional(r, "library")} {Describe(findings[id])}"));
        var expected = Expected("relationships")
            .Select(e => $"{Text(e, "application")} {Text(e, "via")} {Optional(e, "library")} {DescribeExpected(e)}");

        Assert.Equal(expected.Order(StringComparer.Ordinal), actual.Order(StringComparer.Ordinal));
    }

    [Fact]
    public void Exactly_the_expected_findings_are_unassigned_with_their_reasons()
    {
        var findings = FindingsById;
        var actual = Scan.Unassigned.SelectMany(r =>
            FindingIds(r).Select(id => $"{Text(r, "status")} {Text(r, "reason")} {Optional(r, "project")} {Describe(findings[id])}"));
        var expected = Expected("unassigned")
            .Select(e => $"{Text(e, "status")} {Text(e, "reason")} {Optional(e, "project")} {DescribeExpected(e)}");

        Assert.Equal(expected.Order(StringComparer.Ordinal), actual.Order(StringComparer.Ordinal));
    }

    [Fact]
    public void Every_finding_is_attributed_or_unassigned_and_never_both()
    {
        var attributed = Scan.Attributions.SelectMany(FindingIds).ToHashSet();
        var unassigned = Scan.Unassigned.SelectMany(FindingIds).ToList();

        Assert.NotEmpty(attributed);
        Assert.Empty(attributed.Intersect(unassigned));
        Assert.Equal(unassigned.Count, unassigned.Distinct().Count());
        Assert.Equal(FindingsById.Keys.Order(StringComparer.Ordinal), attributed.Union(unassigned).Order(StringComparer.Ordinal));
    }

    [Fact]
    public void No_record_refers_to_anything_that_has_not_been_sent()
    {
        var sent = new HashSet<string>();
        foreach (var batch in Scan.Notifications.Select(n => n["batch"]).Where(b => b is not null))
        {
            foreach (var name in new[] { "findings", "sourceFindings", "applications", "dependencies" })
            {
                sent.UnionWith(batch![name]?.AsArray().Select(item => Text(item!, "id")) ?? []);
            }

            foreach (var record in Records(batch!["attributions"]).Concat(Records(batch["unassigned"])))
            {
                Assert.Contains(Text(record, "dependencyId"), sent);
                Assert.All(FindingIds(record), id => Assert.Contains(id, sent));
                if (record["applicationId"] is { } application)
                {
                    Assert.Contains(application.GetValue<string>(), sent);
                }
            }
        }

        static IEnumerable<JsonObject> Records(JsonNode? array) => array?.AsArray().Select(n => n!.AsObject()) ?? [];
    }

    [Fact]
    public void Relationships_connect_only_an_application_to_a_dependency()
    {
        var applications = Scan.Applications.Select(a => Text(a, "id")).ToHashSet();
        var dependencies = Scan.Dependencies.Select(d => Text(d, "id")).ToHashSet();

        Assert.Equal(dependencies.Count, Scan.Dependencies.Count);
        Assert.Empty(applications.Intersect(dependencies));
        Assert.All(Scan.Attributions, r =>
        {
            Assert.Contains(Text(r, "applicationId"), applications);
            Assert.Contains(Text(r, "dependencyId"), dependencies);
            Assert.Subset(
                new HashSet<string> { "applicationId", "dependencyId", "via", "library", "matchedBySettingName", "findingIds" },
                r.Select(p => p.Key).ToHashSet());
        });
    }

    [Fact]
    public void A_dependency_is_unresolved_exactly_when_its_findings_are()
    {
        var findings = FindingsById;
        var unresolved = Scan.Dependencies.ToDictionary(d => Text(d, "id"), d => Text(d, "status") == "unresolved");

        Assert.All(Scan.Attributions.Concat(Scan.Unassigned), r =>
            Assert.All(FindingIds(r), id => Assert.Equal(unresolved[Text(r, "dependencyId")], Text(findings[id], "status") == "unresolved")));
    }

    [Fact]
    public void Exactly_the_expected_projects_need_review()
    {
        static string Describe(JsonObject p) => $"{Text(p, "projectPath")} {Text(p, "name")} {Text(p, "reason")}";

        Assert.Equal(Expected("reviewProjects").Select(Describe), Scan.ReviewProjects.Select(Describe));
    }

    [Fact]
    public void The_unreadable_project_is_reported_and_the_scan_is_partial()
    {
        var diagnostic = Assert.Single(Scan.Diagnostics);

        Assert.Equal("scan.project_unreadable", Text(diagnostic, "code"));
        Assert.Equal("review/Unreadable/Unreadable.csproj", Text(diagnostic["location"]!, "filePath"));
        Assert.Equal("partial", Text(Scan.Summary, "state"));
    }

    /// <summary>Everything the scan found, without progress and timing.</summary>
    private static string Content(ScanRunner.Scan scan) => string.Join(
        '\n',
        new[] { scan.Findings, scan.SourceFindings, scan.Applications, scan.ReviewProjects, scan.Dependencies, scan.Attributions, scan.Unassigned, scan.Diagnostics }
            .SelectMany(items => items.Select(item => item.ToJsonString())));

    [Fact]
    public void Ten_scans_of_the_same_repository_give_the_same_results_in_the_same_order()
    {
        var first = Content(Scan);

        for (var run = 1; run < 10; run++)
        {
            Assert.Equal(first, Content(ScanRunner.Run([ScanRunner.AttributionFixtureRoot], method: ScanRunner.WorkspaceMethod)));
        }
    }

    [Fact]
    public void An_application_of_one_workspace_folder_gets_what_it_uses_from_another()
    {
        var root = Directory.CreateTempSubdirectory("outboundlens-").FullName;
        try
        {
            Add(root, "first/App/App.csproj", """
                <Project Sdk="Microsoft.NET.Sdk.Web">
                  <ItemGroup>
                    <ProjectReference Include="../../second/Lib/Lib.csproj" />
                    <Compile Include="../../second/Shared/Linked.cs" />
                  </ItemGroup>
                </Project>
                """);
            Add(root, "second/Lib/Lib.csproj", """<Project Sdk="Microsoft.NET.Sdk" />""");
            Add(root, "second/Lib/LibClient.cs", Client("LibClient", "https://library.invalid/"));
            Add(root, "second/Shared/Linked.cs", Client("Linked", "https://linked.invalid/"));

            var scan = ScanRunner.Run([Path.Combine(root, "first"), Path.Combine(root, "second")], method: ScanRunner.WorkspaceMethod);

            var application = Assert.Single(scan.Applications);
            Assert.Equal(0, application["workspaceFolder"]!.GetValue<int>());
            var findings = scan.SourceFindings.ToDictionary(f => Text(f, "id"));
            Assert.Equal(
                ["included - https://linked.invalid/ 1", "library Lib https://library.invalid/ 1"],
                scan.Attributions
                    .Select(r =>
                    {
                        var finding = findings[Assert.Single(FindingIds(r))];
                        return $"{Text(r, "via")} {Optional(r, "library")} {Text(finding, "maskedValue")} {finding["workspaceFolder"]!.GetValue<int>()}";
                    })
                    .Order(StringComparer.Ordinal));
            Assert.Empty(scan.Unassigned);
        }
        finally
        {
            Directory.Delete(root, recursive: true);
        }
    }

    private static void Add(string root, string path, string content)
    {
        var full = Path.Combine(root, path);
        Directory.CreateDirectory(Path.GetDirectoryName(full)!);
        File.WriteAllText(full, content);
    }

    private static string Client(string name, string url) => $$"""
        using System.Net.Http;

        public sealed class {{name}}
        {
            private readonly HttpClient _client = new();

            public void Call() => _client.GetAsync("{{url}}");
        }
        """;

    [Fact]
    public void The_summary_counts_the_project_files_of_the_fixture()
    {
        var excluded = new[] { "bin", "obj", "node_modules", "packages" };
        var projects = Directory
            .EnumerateFiles(ScanRunner.AttributionFixtureRoot, "*.csproj", SearchOption.AllDirectories)
            .Select(p => Path.GetRelativePath(ScanRunner.AttributionFixtureRoot, p).Split(Path.DirectorySeparatorChar))
            .Count(parts => !parts.Any(part => excluded.Contains(part, StringComparer.OrdinalIgnoreCase)));

        Assert.True(projects > 0);
        Assert.Equal(projects, Scan.Summary["projectFilesFound"]!.GetValue<int>());
    }

    [Theory]
    [InlineData(false, 0)]
    [InlineData(true, 1)]
    public void Only_CSharp_projects_outside_build_output_are_counted(bool withOne, int expected)
    {
        var root = Directory.CreateTempSubdirectory("outboundlens-").FullName;
        try
        {
            const string Project = """<Project Sdk="Microsoft.NET.Sdk" />""";
            Add(root, "F/F.fsproj", Project);
            Add(root, "V/V.vbproj", Project);
            Add(root, "bin/Built.csproj", Project);
            Add(root, "obj/Generated.csproj", Project);
            Add(root, "node_modules/x/Package.csproj", Project);
            if (withOne)
            {
                Add(root, "src/Real/Real.csproj", Project);
            }

            var scan = ScanRunner.Run([root], method: ScanRunner.WorkspaceMethod);

            Assert.Equal(expected, scan.Summary["projectFilesFound"]!.GetValue<int>());
        }
        finally
        {
            Directory.Delete(root, recursive: true);
        }
    }

    [Fact]
    public void Every_line_follows_the_protocol()
    {
        var results = ContractOracle.Validate("analyzer-notification", [.. Scan.Lines.SkipLast(1)]);

        Assert.All(results, r => Assert.True(r.Valid, r.Errors));
        Assert.All(ContractOracle.Validate("analyzer-response", [Scan.Lines[^1]]), r => Assert.True(r.Valid, r.Errors));
    }
}
