using System.Text.RegularExpressions;

namespace OutboundLens.Analyzer.IntegrationTests;

/// <summary>
/// SC-003: secrets planted in values, key names, reference defaults, placeholders, URL paths, user
/// information, malformed files and the environment appear nowhere in the analyzer's output.
/// </summary>
public sealed partial class SecretLeakTests
{
    private const string Canary = "OUTBOUNDLENS_CANARY";

    private static readonly Lazy<ScanRunner.Scan> _scan = new(() => ScanRunner.Run(
        [ScanRunner.FixtureRoot],
        new Dictionary<string, string>
        {
            ["OUTBOUNDLENS_CANARY"] = $"{Canary}_FROM_ENVIRONMENT",
            ["SAMPLE"] = $"{Canary}_SAMPLE_VARIABLE",
        }));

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
        string[] places = ["USER", "PASSWORD", "KEYNAME_3c", "PATH_4d", "HOOK", "HOOK_SEGMENT", "USERINFO", "QUERY", "FRAGMENT", "UNCLOSED", "DEFAULT", "ANGLE", "MALFORMED", "XMLUSER", "XMLPASSWORD", "XMLQUERY", "XMLTOKEN"];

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
    public void The_other_fixture_secrets_are_masked_too()
    {
        Assert.DoesNotContain("fixture-password", _scan.Value.Stdout, StringComparison.Ordinal);
        Assert.DoesNotContain("guest", _scan.Value.Stdout, StringComparison.Ordinal);
        Assert.DoesNotContain("User Id=shop", _scan.Value.Stdout, StringComparison.Ordinal);
    }
}
