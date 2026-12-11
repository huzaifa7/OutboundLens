using System.Text.RegularExpressions;

namespace OutboundLens.Analyzer.IntegrationTests;

/// <summary>
/// SC-003: secrets planted in values, key names, reference defaults, placeholders, URL paths, user
/// information, malformed files and the environment appear nowhere in the analyzer's output. Feature 2
/// SC-005 adds the places in source code.
/// </summary>
public sealed partial class SecretLeakTests
{
    private const string Canary = "OUTBOUNDLENS_CANARY";

    /// <summary>Every environment variable the fixture's references name.</summary>
    private static readonly string[] _referencedVariables =
    [
        "OL_WINDOWS_URL", "OL_SHELL_URL", "OL_BUILD_URL", "OlOctopusUrl", "ol-mustache-url", "OlUnderscoreUrl", "OL_VERSION",
        "OL_TENANT", "OL_DB_HOST", "OL_DB_PASSWORD",
    ];

    private static readonly Lazy<ScanRunner.Scan> _scan = new(() => ScanRunner.Run(
        [ScanRunner.FixtureRoot],
        _referencedVariables
            .Append("OUTBOUNDLENS_CANARY")
            .Append("SAMPLE")
            .ToDictionary(name => name, name => $"{Canary}_VALUE_OF_{name.Replace('-', '_')}")));

    private static readonly Lazy<ScanRunner.Scan> _sourceScan = new(() => ScanRunner.Run(
        [ScanRunner.SourceFixtureRoot],
        SourceFiles()
            .SelectMany(file => EnvironmentRead().Matches(File.ReadAllText(file)).Select(m => m.Groups[1].Value))
            .Append(Canary)
            .Distinct()
            .ToDictionary(name => name, name => $"{Canary}_VALUE_OF_{name}"),
        method: ScanRunner.WorkspaceMethod));

    private static readonly Lazy<ScanRunner.Scan> _classificationScan = new(() =>
        ScanRunner.Run([ScanRunner.ClassificationFixtureRoot], method: ScanRunner.WorkspaceMethod));

    [GeneratedRegex("OUTBOUNDLENS_CANARY[A-Za-z0-9_]*")]
    private static partial Regex PlantedCanary();

    [GeneratedRegex("""GetEnvironmentVariable\("([A-Za-z0-9_]+)"\)""")]
    private static partial Regex EnvironmentRead();

    private static IEnumerable<string> SourceFiles() =>
        Directory.EnumerateFiles(ScanRunner.SourceFixtureRoot, "*.cs", SearchOption.AllDirectories);

    /// <summary>Every canary written into the fixture, so a new one is checked without editing this test.</summary>
    private static IEnumerable<string> Planted() => PlantedIn(ScanRunner.FixtureRoot);

    private static IEnumerable<string> PlantedIn(string root) =>
        Directory.EnumerateFiles(root, "*", SearchOption.AllDirectories)
            .SelectMany(file => PlantedCanary().Matches(File.ReadAllText(file)).Select(m => m.Value))
            .Distinct();

    [Fact]
    public void The_fixture_plants_a_canary_in_every_listed_place()
    {
        string[] places = ["USER", "PASSWORD", "KEYNAME_3c", "PATH_4d", "HOOK", "HOOK_SEGMENT", "USERINFO", "QUERY", "FRAGMENT", "UNCLOSED", "DEFAULT", "ANGLE", "MALFORMED", "XMLUSER", "XMLPASSWORD", "XMLQUERY", "XMLTOKEN", "SHELLDEFAULT", "ANGLEREF", "VAULT"];

        Assert.Superset(places.Select(p => $"{Canary}_{p}").ToHashSet(), Planted().ToHashSet());
    }

    [Fact]
    public void No_canary_appears_on_stdout()
    {
        Assert.NotEmpty(_scan.Value.Findings);
        Assert.NotEmpty(_scan.Value.Diagnostics);
        Assert.DoesNotContain(Canary, _scan.Value.Stdout, StringComparison.OrdinalIgnoreCase);
    }

    [Fact]
    public void No_canary_appears_on_stderr()
    {
        Assert.NotEmpty(_scan.Value.Stderr);
        Assert.DoesNotContain(Canary, _scan.Value.Stderr, StringComparison.OrdinalIgnoreCase);
    }

    [Fact]
    public void Every_reference_form_is_listed_with_its_name_and_no_value()
    {
        var references = _scan.Value.Findings
            .Where(f => (string?)f["location"]!["filePath"] == "appsettings.References.json")
            .SelectMany(f => f["references"]!.AsArray())
            .ToList();

        Assert.Equal(14, references.Count);
        Assert.Equal(
            ["environment_variable", "placeholder", "secret_store"],
            references.Select(r => (string)r!["type"]!).Distinct().Order(StringComparer.Ordinal));

        // Variables set in the analyzer's environment are named, and their values are never looked up.
        Assert.Superset(
            _referencedVariables.Where(v => v != "OL_DB_PASSWORD").ToHashSet(),
            references.Select(r => (string?)r!["name"]).OfType<string>().ToHashSet());
    }

    [Fact]
    public void No_canary_appears_in_the_output_of_a_source_scan()
    {
        var scan = _sourceScan.Value;

        Assert.Contains(scan.SourceFindings, f => (string?)f["location"]!["filePath"] == "Secrets/PlantedSecrets.cs");
        Assert.DoesNotContain(Canary, scan.Stdout, StringComparison.OrdinalIgnoreCase);
        Assert.NotEmpty(scan.Stderr);
        Assert.DoesNotContain(Canary, scan.Stderr, StringComparison.OrdinalIgnoreCase);
    }

    /// <summary>Feature 4: grouping findings, and matching code to settings, shows nothing that was hidden.</summary>
    [Fact]
    public void No_canary_appears_in_grouped_or_matched_results()
    {
        string[] places = ["QUERY", "MATCHED", "GROUPED", "USERINFO", "MATCHED_URL", "CACHE", "SIGNATURE", "SOURCE_QUERY", "BUS_KEY", "FRAGMENT"];
        Assert.Superset(places.Select(p => $"{Canary}_{p}").ToHashSet(), PlantedIn(ScanRunner.ClassificationFixtureRoot).ToHashSet());
        var scan = _classificationScan.Value;

        Assert.NotEmpty(scan.Dependencies);
        Assert.Contains(scan.Attributions, a => a["matchedBySettingName"] is not null);
        Assert.DoesNotContain(Canary, scan.Stdout, StringComparison.OrdinalIgnoreCase);
        Assert.NotEmpty(scan.Stderr);
        Assert.DoesNotContain(Canary, scan.Stderr, StringComparison.OrdinalIgnoreCase);
    }

    [Fact]
    public void The_other_fixture_secrets_are_masked_too()
    {
        Assert.DoesNotContain("fixture-password", _scan.Value.Stdout, StringComparison.Ordinal);
        Assert.DoesNotContain("guest", _scan.Value.Stdout, StringComparison.Ordinal);
        Assert.DoesNotContain("User Id=shop", _scan.Value.Stdout, StringComparison.Ordinal);
    }
}

/// <summary>Feature 3: nothing written inside a project or shared build file is ever output.</summary>
public sealed class ProjectFileSecretTests : IDisposable
{
    private const string Canary = "OUTBOUNDLENS_CANARY";

    private readonly string _root = Directory.CreateTempSubdirectory("outboundlens-").FullName;

    public void Dispose() => Directory.Delete(_root, recursive: true);

    private void Add(string path, string content)
    {
        var full = Path.Combine(_root, path);
        Directory.CreateDirectory(Path.GetDirectoryName(full)!);
        File.WriteAllText(full, content);
    }

    [Fact]
    public void Canaries_in_project_properties_package_versions_and_shared_files_are_never_output()
    {
        Add("Directory.Build.props", $"<Project><PropertyGroup><FeedPassword>{Canary}_PROPS</FeedPassword></PropertyGroup></Project>");
        Add("Directory.Build.targets", $"<Project><PropertyGroup><Token>{Canary}_TARGETS</Token></PropertyGroup></Project>");
        Add("Directory.Packages.props", $"<Project><ItemGroup><PackageVersion Include=\"A\" Version=\"{Canary}_CENTRAL\"/></ItemGroup></Project>");
        Add("App/App.csproj", $"""
            <Project Sdk="Microsoft.NET.Sdk.Web">
              <PropertyGroup><UserSecretsId>{Canary}_SECRETS_ID</UserSecretsId><ApiKey>{Canary}_KEY</ApiKey></PropertyGroup>
              <ItemGroup>
                <PackageReference Include="Some.Package" Version="{Canary}_VERSION" />
                <Compile Include="../{Canary}_INCLUDE/*.cs" />
                <ProjectReference Include="../{Canary}_REFERENCE/Missing.csproj" />
              </ItemGroup>
            </Project>
            """);
        Add("Odd/Odd.csproj", $"<Project Sdk=\"{Canary}_SDK\"><PropertyGroup><OutputType>{Canary}_OUTPUT</OutputType></PropertyGroup></Project>");
        Add("Broken/Broken.csproj", $"<Project><PropertyGroup><Password>{Canary}_BROKEN</Password>");
        Add("App/appsettings.json", """{ "Api": { "Url": "https://api.invalid/" } }""");

        var scan = ScanRunner.Run([_root], method: ScanRunner.WorkspaceMethod);

        Assert.Single(scan.Applications);
        Assert.Equal(2, scan.ReviewProjects.Count);
        Assert.NotEmpty(scan.Diagnostics);
        Assert.DoesNotContain(Canary, scan.Stdout, StringComparison.OrdinalIgnoreCase);
        Assert.DoesNotContain(Canary, scan.Stderr, StringComparison.OrdinalIgnoreCase);
    }
}
