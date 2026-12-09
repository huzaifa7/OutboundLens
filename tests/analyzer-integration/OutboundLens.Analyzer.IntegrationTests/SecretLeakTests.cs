using System.Text.RegularExpressions;

namespace OutboundLens.Analyzer.IntegrationTests;

/// <summary>
/// SC-003: secrets planted in values, key names, reference defaults, placeholders, URL paths, user
/// information, malformed files and the environment appear nowhere in the analyzer's output.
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

    [GeneratedRegex("OUTBOUNDLENS_CANARY[A-Za-z0-9_]*")]
    private static partial Regex PlantedCanary();

    /// <summary>Every canary written into the fixture, so a new one is checked without editing this test.</summary>
    private static IEnumerable<string> Planted() =>
        Directory.EnumerateFiles(ScanRunner.FixtureRoot, "*", SearchOption.AllDirectories)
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
    public void The_other_fixture_secrets_are_masked_too()
    {
        Assert.DoesNotContain("fixture-password", _scan.Value.Stdout, StringComparison.Ordinal);
        Assert.DoesNotContain("guest", _scan.Value.Stdout, StringComparison.Ordinal);
        Assert.DoesNotContain("User Id=shop", _scan.Value.Stdout, StringComparison.Ordinal);
    }
}
