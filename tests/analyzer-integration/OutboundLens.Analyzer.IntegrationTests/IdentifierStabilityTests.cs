using System.Text.Json.Nodes;

namespace OutboundLens.Analyzer.IntegrationTests;

/// <summary>
/// Spec FR-017 and SC-004: an identifier stays the same while the thing it identifies does, whatever else
/// changes in the repository. Scans copies of the classification fixture.
/// </summary>
public sealed class IdentifierStabilityTests : IDisposable
{
    private readonly string _root = Directory.CreateTempSubdirectory("outboundlens-").FullName;

    public IdentifierStabilityTests()
    {
        foreach (var file in Directory.EnumerateFiles(ScanRunner.ClassificationFixtureRoot, "*", SearchOption.AllDirectories))
        {
            var copy = Path.Combine(_root, Path.GetRelativePath(ScanRunner.ClassificationFixtureRoot, file));
            Directory.CreateDirectory(Path.GetDirectoryName(copy)!);
            File.Copy(file, copy);
        }
    }

    public void Dispose() => Directory.Delete(_root, recursive: true);

    private static ScanRunner.Scan ScanOf(string root) => ScanRunner.Run([root], method: ScanRunner.WorkspaceMethod);

    private static List<string> Ids(IEnumerable<JsonObject> records) => [.. records.Select(r => (string)r["id"]!)];

    private void Change(string path, string from, string to)
    {
        var full = Path.Combine(_root, path);
        var content = File.ReadAllText(full);
        Assert.Contains(from, content, StringComparison.Ordinal);
        File.WriteAllText(full, content.Replace(from, to, StringComparison.Ordinal));
    }

    [Fact]
    public void Where_the_repository_is_stored_does_not_change_an_identifier()
    {
        var original = ScanOf(ScanRunner.ClassificationFixtureRoot);

        var copy = ScanOf(_root);

        Assert.Equal(Ids(original.Dependencies), Ids(copy.Dependencies));
        Assert.Equal(Ids(original.Applications), Ids(copy.Applications));
    }

    [Fact]
    public void Moved_lines_more_references_and_new_dependencies_leave_every_identifier_as_it_was()
    {
        var before = ScanOf(_root);

        // Every line moves.
        Change("src/Shop.Api/Clients.cs", "using System;", "\n\n\nusing System;");
        Change("src/Shop.Api/appsettings.json", "  \"CatalogueUrl\"", "\n\n\n  \"CatalogueUrl\"");
        // A second unnamed use in the same method.
        Change(
            "src/Shop.Api/Clients.cs",
            "public void Once(HttpClient client, string address)\r\n    {".ReplaceLineEndings(LineEndingOf("src/Shop.Api/Clients.cs")),
            "public void Once(HttpClient client, string address)\r\n    {\r\n        client.BaseAddress = new Uri(address);"
                .ReplaceLineEndings(LineEndingOf("src/Shop.Api/Clients.cs")));
        // A second reference to a destination, and an unrelated one.
        File.WriteAllText(Path.Combine(_root, "src/Shop.Api/More.cs"), """
            using System.Net.Http;

            class More
            {
                void Run(HttpClient client)
                {
                    client.GetAsync("https://catalogue.invalid/v1");
                    client.GetAsync("https://unrelated.invalid/");
                }
            }
            """);
        var after = ScanOf(_root);

        Assert.Subset(Ids(after.Dependencies).ToHashSet(), Ids(before.Dependencies).ToHashSet());
        Assert.Equal(Ids(before.Dependencies).Count + 1, Ids(after.Dependencies).Count);
        Assert.Equal(Ids(before.Applications), Ids(after.Applications));
        Assert.Equal(before.SourceFindings.Count + 3, after.SourceFindings.Count);
    }

    [Fact]
    public void Changing_a_destination_changes_its_identifier_and_no_other()
    {
        var before = Ids(ScanOf(_root).Dependencies);

        Change("src/Shop.Api/appsettings.json", "https://billing.invalid/api", "https://billing.invalid/v2");
        var after = Ids(ScanOf(_root).Dependencies);

        Assert.Single(before.Except(after));
        Assert.Single(after.Except(before));
    }

    private string LineEndingOf(string path) =>
        File.ReadAllText(Path.Combine(_root, path)).Contains("\r\n", StringComparison.Ordinal) ? "\r\n" : "\n";
}
