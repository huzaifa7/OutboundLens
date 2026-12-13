using System.Text.Json;
using System.Text.RegularExpressions;
using OutboundLens.Analyzer.Attribution.Classification;
using OutboundLens.Analyzer.Configuration.Files;
using OutboundLens.Analyzer.Source.Catalogue;
using OutboundLens.Analyzer.Source.Selection;
using OutboundLens.Analyzer.UnitTests.Configuration;

namespace OutboundLens.Analyzer.UnitTests.Documentation;

/// <summary>
/// The documented lists are the ones the analyzer uses, both ways (Feature 10, spec FR-016). A failure
/// names the page and the entry.
/// </summary>
public sealed partial class DocumentationDriftTests
{
    private const string ConfigurationPage = "docs/configuration-discovery.md";
    private const string SourcePage = "docs/source-discovery.md";
    private const string AttributionPage = "docs/application-attribution.md";

    [GeneratedRegex("`([^`]+)`")]
    private static partial Regex Code();

    [Fact]
    public void The_skipped_folders_of_configuration_are_listed()
    {
        var listed = Tokens(Line(ConfigurationPage, "- Folders named"));

        Same(ConfigurationPage, "skipped folders", WorkspaceWalker.ExcludedDirectoryNames, listed);
    }

    [Fact]
    public void The_skipped_folders_of_source_are_listed_or_are_tool_folders()
    {
        var row = Line(SourcePage, "| Folders ");
        Assert.Contains("tool folders", row, StringComparison.Ordinal);

        Same(SourcePage, "skipped folders", WorkspaceWalker.ExcludedDirectoryNames.Where(n => !n.StartsWith('.')), Tokens(row));
    }

    [Fact]
    public void The_configuration_file_names_that_are_read_are_listed()
    {
        var listed = Section(ConfigurationPage, "## Files that are read")
            .Split('\n')
            .Where(l => l.StartsWith("| ", StringComparison.Ordinal))
            .SelectMany(l => Tokens(l.Split('|')[1]))
            .ToList();
        using var tree = new TempTree();
        var expected = listed.Select(name => name.Replace("*", "Sample", StringComparison.Ordinal)).ToList();
        foreach (var name in expected)
        {
            tree.Add(name);
        }

        // Names near the documented ones, which must not be read.
        foreach (var name in (string[])["appsettings.yaml", "settings.json", "package.json", "config.ini", ".env", "web.yaml", "app.toml", "a.resx"])
        {
            tree.Add(name);
        }

        var found = WorkspaceWalker.Walk(tree.Root, cancellationToken: TestContext.Current.CancellationToken).Files;

        Same(ConfigurationPage, "file names", found.Select(f => f.RelativePath), expected);
        Assert.Equal(Enum.GetValues<ConfigFormat>(), found.Select(f => f.Format).Distinct().Order());
    }

    [Fact]
    public void The_generated_file_markers_of_configuration_are_listed()
    {
        var listed = Tokens(Line(ConfigurationPage, "- Generated files")).Where(t => t.StartsWith('.'));

        Same(ConfigurationPage, "generated-file markers", WorkspaceWalker.GeneratedNameMarkers, listed);
    }

    [Fact]
    public void The_test_project_markers_are_listed()
    {
        var line = Line(ConfigurationPage, "- Test projects");
        var listed = Tokens(line).Where(t => !t.StartsWith("Directory.", StringComparison.Ordinal));

        Same(ConfigurationPage, "test-project markers", TestProjectDetector.TestPackages.Concat(["IsTestProject", "MSTest.Sdk"]), listed);
    }

    [Fact]
    public void The_test_folders_and_generated_names_of_source_are_listed()
    {
        Same(
            SourcePage,
            "test folders",
            SourceSelection.TestDirectoryNames.Concat(SourceSelection.TestDirectorySuffixes),
            Tokens(Line(SourcePage, "| Test folders ")));
        Same(
            SourcePage,
            "generated file names",
            SourceSelection.GeneratedSuffixes,
            Tokens(Line(SourcePage, "| Generated files ")).Where(t => t.StartsWith('.')));
    }

    [Fact]
    public void Every_type_and_member_that_is_recognised_is_listed()
    {
        var code = PatternCatalogue.Entries.SelectMany(entry =>
        {
            IReadOnlyList<string> types = entry.Types.Count > 0 ? entry.Types
                : entry.Shape == PatternShape.RegistrationAssignment ? [entry.RegistrationMethod!]
                : ["(extension)"];
            IReadOnlyList<string> members = entry.Members.Count > 0 ? entry.Members : ["constructor"];
            return types.SelectMany(type => members.Select(member => $"{type}.{member}"));
        });
        var page = Section(SourcePage, "### Types and members")
            .Split('\n')
            .Where(l => l.StartsWith("| ", StringComparison.Ordinal))
            .Select(l => l.Split('|'))
            .SelectMany(cells =>
            {
                var types = cells[1].Contains("Any options builder", StringComparison.Ordinal) ? ["(extension)"] : Tokens(cells[1]).ToList();
                var members = cells[2].Trim() == "constructor" ? ["constructor"] : Tokens(cells[2]).ToList();
                return types.SelectMany(type => members.Select(member => $"{type}.{member}"));
            });

        Same(SourcePage, "types and members", code.Distinct(), page.Distinct());
        foreach (var method in PatternCatalogue.Entries.Select(e => e.RegistrationMethod).OfType<string>())
        {
            Assert.Contains($"`{method}`", Read(SourcePage), StringComparison.Ordinal);
        }
    }

    [Fact]
    public void The_declarations_that_classify_a_project_are_listed()
    {
        var tokens = Tokens(Section(AttributionPage, "## Which projects are applications")).Distinct().ToList();
        var missing = Signals.NamedDeclarations.Except(tokens).ToList();
        // A dotted name on the page is a package or SDK the code must know.
        var unknown = tokens
            .Where(t => t.Contains('.', StringComparison.Ordinal) && !t.StartsWith('.') && !t.StartsWith("Directory.", StringComparison.Ordinal))
            .Except(Signals.NamedDeclarations)
            .ToList();

        Assert.True(
            missing.Count == 0 && unknown.Count == 0,
            $"{AttributionPage}: missing from the page: {string.Join(", ", missing)}; not in the code: {string.Join(", ", unknown)}");
    }

    [Fact]
    public void Every_kind_of_application_is_listed()
    {
        var documented = new Dictionary<string, string>
        {
            ["web"] = "A web application or API",
            ["azure-functions"] = "An Azure Functions app",
            ["worker"] = "A worker service",
            ["desktop"] = "A desktop application",
            ["console"] = "A console application",
        };
        using var schema = JsonDocument.Parse(Read("src/contracts/schemas/application.schema.json"));
        var kinds = schema.RootElement.GetProperty("properties").GetProperty("kind").GetProperty("enum")
            .EnumerateArray().Select(k => k.GetString()!);
        var page = Section(AttributionPage, "## Which projects are applications");

        Same(AttributionPage, "application kinds", kinds, documented.Keys);
        foreach (var phrase in documented.Values.Concat(["A library", "A tool", "Needing review", "Not shown"]))
        {
            Assert.True(page.Contains($"| {phrase}", StringComparison.Ordinal), $"{AttributionPage}: no row says \"{phrase}\"");
        }
    }

    private static void Same(string page, string what, IEnumerable<string> code, IEnumerable<string> listed)
    {
        var inCode = code.ToList();
        var onPage = listed.ToList();
        var missing = inCode.Except(onPage).ToList();
        var unknown = onPage.Except(inCode).ToList();
        Assert.True(
            missing.Count == 0 && unknown.Count == 0,
            $"{page}, {what}: missing from the page: {string.Join(", ", missing)}; not in the code: {string.Join(", ", unknown)}");
    }

    private static IEnumerable<string> Tokens(string text) => Code().Matches(text).Select(m => m.Groups[1].Value);

    private static string Read(string relativePath)
    {
        var directory = new DirectoryInfo(AppContext.BaseDirectory);
        while (directory is not null && !File.Exists(Path.Combine(directory.FullName, "global.json")))
        {
            directory = directory.Parent;
        }

        Assert.NotNull(directory);
        return File.ReadAllText(Path.Combine(directory.FullName, relativePath)).ReplaceLineEndings("\n");
    }

    private static string Line(string page, string start)
    {
        var line = Read(page).Split('\n').FirstOrDefault(l => l.StartsWith(start, StringComparison.Ordinal));
        Assert.True(line is not null, $"{page}: no line starts \"{start}\"");
        return line;
    }

    /// <summary>The text under a heading, up to the next heading of the same or a higher level.</summary>
    private static string Section(string page, string heading)
    {
        var lines = Read(page).Split('\n');
        var start = Array.IndexOf(lines, heading);
        Assert.True(start >= 0, $"{page}: no heading \"{heading}\"");
        var level = heading.IndexOf(' ', StringComparison.Ordinal);
        return string.Join('\n', lines.Skip(start + 1).TakeWhile(l =>
            !(l.StartsWith('#') && l.IndexOf(' ', StringComparison.Ordinal) <= level)));
    }
}
