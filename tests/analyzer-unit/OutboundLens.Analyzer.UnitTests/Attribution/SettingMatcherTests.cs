using OutboundLens.Analyzer.Attribution;
using OutboundLens.Analyzer.Attribution.Dependencies;
using OutboundLens.Analyzer.Configuration.Masking;
using OutboundLens.Analyzer.Core.Protocol;

namespace OutboundLens.Analyzer.UnitTests.Attribution;

/// <summary>Classification rules sections 5 and 8 and spec FR-013a: code that reads a setting by name.</summary>
public sealed class SettingMatcherTests : IDisposable
{
    private readonly AttributionHarness _repo = new();

    public SettingMatcherTests() => _repo.Web("One").Web("Two").Library("Lib");

    public void Dispose() => _repo.Dispose();

    private string The(string findingId) => Assert.Single(_repo.DependenciesOf(findingId));

    private bool IsMatched(string findingId) => _repo.Attributions.Any(a => a.MatchedBySettingName && a.FindingIds.Contains(findingId));

    private void AssertMatched(string reference, params string[] declarations)
    {
        Assert.True(IsMatched(reference));
        Assert.Equal(declarations.Select(The).Order(StringComparer.Ordinal), _repo.DependenciesOf(reference).Order(StringComparer.Ordinal));
        Assert.All(_repo.Attributions.Where(a => a.FindingIds.Contains(reference)), a => Assert.True(a.MatchedBySettingName));
    }

    private void AssertOnItsOwn(string reference, params string[] declarations)
    {
        Assert.False(IsMatched(reference));
        Assert.DoesNotContain(The(reference), declarations.Select(The));
        Assert.Equal("unresolved", _repo.Dependency(The(reference)).Status);
    }

    [Fact]
    public void Code_that_reads_a_declared_setting_is_evidence_of_the_declared_dependency()
    {
        var declared = _repo.Setting("One/appsettings.json", key: "Payments:Url");
        var read = _repo.Reads("One/A.cs", "Payments:Url");

        _repo.Run();

        AssertMatched(read, declared);
        var dependency = Assert.Single(_repo.Dependencies);
        Assert.Equal("http-api", dependency.Category);
        Assert.Equal("confirmed", dependency.Status);
    }

    [Fact]
    public void The_matched_findings_are_in_a_record_of_their_own()
    {
        var declared = _repo.Setting("One/appsettings.json", key: "Payments:Url");
        var read = _repo.Reads("One/A.cs", "Payments:Url");

        _repo.Run();

        Assert.Equal(
            [(false, declared), (true, read)],
            _repo.Attributions.Select(a => (a.MatchedBySettingName, Assert.Single(a.FindingIds))));
    }

    [Theory]
    [InlineData("appSettings/PaymentsUrl", "PaymentsUrl")]
    [InlineData("connectionStrings/Orders", "ConnectionStrings:Orders")]
    [InlineData("ConnectionStrings:Orders", "connectionstrings:ORDERS")]
    public void Names_are_compared_on_the_whole_path_ignoring_case_in_either_format(string declaredAt, string read)
    {
        var declared = _repo.Setting("One/web.config", key: declaredAt);
        var reference = _repo.Reads("One/A.cs", read);

        _repo.Run();

        AssertMatched(reference, declared);
    }

    [Theory]
    [InlineData("Payments:Url", "Url")]
    [InlineData("Payments:Url", "Payments")]
    [InlineData("Url", "Payments:Url")]
    [InlineData("Payments:Url", "Billing:Url")]
    public void Part_of_a_path_matches_nothing(string declaredAt, string read)
    {
        var declared = _repo.Setting("One/appsettings.json", key: declaredAt);
        var reference = _repo.Reads("One/A.cs", read);

        _repo.Run();

        AssertOnItsOwn(reference, declared);
    }

    [Fact]
    public void A_reference_with_no_name_or_to_an_environment_variable_is_not_matched()
    {
        var declared = _repo.Setting("One/appsettings.json", key: "API_URL");
        var unnamed = _repo.Reads("One/A.cs", null);
        var variable = _repo.Source("One/B.cs", unresolved: "API_URL");

        _repo.Run();

        AssertOnItsOwn(unnamed, declared);
        AssertOnItsOwn(variable, declared);
    }

    [Fact]
    public void A_setting_with_different_values_in_two_files_puts_the_code_on_each()
    {
        var production = _repo.Setting("One/appsettings.json", "https://live.invalid/", key: "Api:Url");
        var development = _repo.Setting("One/appsettings.Development.json", "https://dev.invalid/", key: "Api:Url");
        var read = _repo.Reads("One/A.cs", "Api:Url");

        _repo.Run();

        AssertMatched(read, production, development);
        Assert.Equal(2, _repo.Dependencies.Count);
    }

    [Fact]
    public void Two_declarations_of_one_value_are_one_dependency_with_the_code_listed_once()
    {
        var first = _repo.Setting("One/appsettings.json", key: "Api:Url");
        var second = _repo.Setting("One/appsettings.Development.json", key: "Api:Url");
        var read = _repo.Reads("One/A.cs", "Api:Url");

        _repo.Run();

        Assert.Equal(The(first), The(second));
        Assert.Equal([read], Assert.Single(_repo.Attributions, a => a.MatchedBySettingName).FindingIds);
    }

    [Fact]
    public void A_setting_declared_only_in_another_application_is_not_matched()
    {
        var declared = _repo.Setting("Two/appsettings.json", key: "Api:Url");
        var read = _repo.Reads("One/A.cs", "Api:Url");

        _repo.Run();

        AssertOnItsOwn(read, declared);
    }

    [Fact]
    public void A_librarys_settings_file_counts_only_for_an_application_that_includes_it()
    {
        _repo.File("Lib/shared.json")
            .Web("Three", "<ProjectReference Include=\"../Lib/Lib.csproj\"/><None Include=\"../Lib/shared.json\"/>")
            .Web("Four", AttributionHarness.Reference("../Lib/Lib.csproj"));
        var declared = _repo.Setting("Lib/shared.json", key: "Api:Url");
        var read = _repo.Reads("Lib/A.cs", "Api:Url");

        _repo.Run();

        var byApplication = _repo.Attributions.Where(a => a.FindingIds.Contains(read))
            .ToDictionary(a => _repo.Applications.Single(x => x.Id == a.ApplicationId).Name);
        Assert.True(byApplication["Three"].MatchedBySettingName);
        Assert.Equal(The(declared), byApplication["Three"].DependencyId);
        Assert.False(byApplication["Four"].MatchedBySettingName);
        Assert.NotEqual(The(declared), byApplication["Four"].DependencyId);
    }

    [Fact]
    public void A_declaration_whose_own_value_is_unresolved_can_be_matched()
    {
        var declared = _repo.Setting(
            "One/appsettings.json",
            "***",
            "unknown",
            "unresolved",
            [new ConfigurationReference { Type = "environment_variable", Name = "API_URL" }],
            key: "Api:Url");
        var read = _repo.Reads("One/A.cs", "Api:Url");

        _repo.Run();

        AssertMatched(read, declared);
        var dependency = Assert.Single(_repo.Dependencies);
        Assert.Equal(("http-api", "unresolved"), (dependency.Category, dependency.Status));
    }

    [Fact]
    public void An_unreadable_declaration_takes_the_category_of_the_code_that_reads_it()
    {
        var declared = _repo.Setting("One/appsettings.json", "***", "unknown", "inferred", key: "Cache:Servers");
        var read = _repo.Reads("One/A.cs", "Cache:Servers", "cache");

        _repo.Run();

        AssertMatched(read, declared);
        Assert.Equal("cache", Assert.Single(_repo.Dependencies).Category);
    }

    [Fact]
    public void One_unclassified_setting_read_as_two_different_things_matches_neither()
    {
        var declared = _repo.Setting("One/appsettings.json", status: "inferred", key: "Shared:Address");
        var asCache = _repo.Reads("One/A.cs", "Shared:Address", "cache");
        var asDatabase = _repo.Reads("One/B.cs", "Shared:Address", "database");

        _repo.Run();

        AssertOnItsOwn(asCache, declared);
        AssertOnItsOwn(asDatabase, declared);
        Assert.Equal("other", _repo.Dependency(The(declared)).Category);
    }

    [Fact]
    public void A_setting_whose_destination_is_something_else_elsewhere_is_not_matched()
    {
        var declared = _repo.Setting("One/appsettings.json", "https://a.invalid/", key: "Cache:Url");
        _repo.Source("Two/A.cs", "https://a.invalid/");
        var read = _repo.Reads("One/A.cs", "Cache:Url", "cache");

        _repo.Run();

        AssertOnItsOwn(read, declared);
    }

    [Fact]
    public void Code_that_no_application_has_is_not_matched()
    {
        var declared = _repo.Setting("Lib/appsettings.json", key: "Api:Url");
        var read = _repo.Reads("Lib/A.cs", "Api:Url");

        _repo.Run();

        Assert.Empty(_repo.Attributions);
        Assert.NotEqual(The(declared), The(read));
    }

    [Fact]
    public void A_matched_reference_does_not_set_the_status_or_the_order_of_a_dependency()
    {
        var read = _repo.Reads("One/A.cs", "Second:Url");
        var first = _repo.Setting("One/appsettings.json", "https://first.invalid/", status: "inferred", key: "First:Url");
        var second = _repo.Setting("One/appsettings.json", "https://second.invalid/", status: "inferred", key: "Second:Url");

        _repo.Run();

        Assert.Equal([The(first), The(second)], _repo.Dependencies.Select(d => d.Id));
        Assert.All(_repo.Dependencies, d => Assert.Equal("inferred", d.Status));
        AssertMatched(read, second);
    }

    [Fact]
    public void Each_matched_dependency_counts_toward_the_link_limit()
    {
        _repo.Attributor = new Attributor { MaxLinks = 4 };
        _repo.Setting("One/appsettings.json", "https://live.invalid/", key: "Api:Url");
        _repo.Setting("One/appsettings.Development.json", "https://dev.invalid/", key: "Api:Url");
        var read = _repo.Reads("One/A.cs", "Api:Url");

        _repo.Run();

        Assert.Equal(2, _repo.DependenciesOf(read).Count);
        Assert.Empty(_repo.Diagnostics);
    }

    [Fact]
    public void A_matched_reference_gets_all_its_links_or_none()
    {
        _repo.Attributor = new Attributor { MaxLinks = 3 };
        var live = _repo.Setting("One/appsettings.json", "https://live.invalid/", key: "Api:Url");
        var dev = _repo.Setting("One/appsettings.Development.json", "https://dev.invalid/", key: "Api:Url");
        var read = _repo.Reads("One/A.cs", "Api:Url");

        _repo.Run();

        Assert.Equal("unattributed attribution_limit", _repo.UnassignedAs(read));
        AssertOnItsOwn(read, live, dev);
    }

    private static Use Declaration(string category, string key = "Api:Url") => new(
        new Candidate
        {
            FindingId = "d" + category,
            IsSource = false,
            Status = "confirmed",
            Category = category,
            Destination = new Destination("https", $"{category}.invalid", string.Empty, string.Empty),
            Place = ["0", "appsettings.json", key],
            KeyPath = key,
        },
        "app");

    private static Use Reading(string category) => new(
        new Candidate
        {
            FindingId = "r" + category,
            IsSource = true,
            Status = "unresolved",
            Category = category,
            References = [("configuration_key", "Api:Url")],
            Place = ["0", "A.cs", "Client", "Run", "http.request"],
        },
        "app");

    [Fact]
    public void A_declaration_with_a_category_of_its_own_is_matched_only_by_code_of_the_same_one()
    {
        var database = Declaration("database");
        var cache = Declaration("cache");
        var reading = Reading("cache");

        var match = Assert.Single(SettingMatcher.Match([database, cache, reading], _ => true));

        Assert.Equal(reading, match.Reference);
        Assert.Equal([cache], match.Declarations);
    }

    [Fact]
    public void With_no_declaration_of_the_same_category_the_code_is_left_alone() =>
        Assert.Empty(SettingMatcher.Match([Declaration("database"), Reading("cache")], _ => true));
}
