using OutboundLens.Analyzer.Core.Protocol;

namespace OutboundLens.Analyzer.UnitTests.Attribution;

/// <summary>Attribution rules section 6 and spec FR-017/FR-017a: which findings are one dependency.</summary>
public sealed class DependencyIdentityTests : IDisposable
{
    private readonly AttributionHarness _repo = new();

    public DependencyIdentityTests() => _repo.Web("One").Web("Two").Library("Lib");

    public void Dispose() => _repo.Dispose();

    private static ConfigurationReference Variable(string? name) => new() { Type = "environment_variable", Name = name };

    private string Unresolved(string file, params ConfigurationReference[] references) =>
        _repo.Setting(file, "***", "unknown", "unresolved", references);

    private string The(string findingId) => Assert.Single(_repo.DependenciesOf(findingId));

    [Fact]
    public void The_same_destination_in_two_applications_is_one_dependency()
    {
        var one = _repo.Source("One/A.cs", "https://shared.invalid/");
        var two = _repo.Source("Two/A.cs", "https://shared.invalid/");

        _repo.Run();

        Assert.Equal(The(one), The(two));
        Assert.Single(_repo.Dependencies);
        Assert.Equal(["One own"], _repo.OwnersOf(one));
        Assert.Equal(["Two own"], _repo.OwnersOf(two));
    }

    [Fact]
    public void Settings_with_the_same_kind_status_and_destination_are_one_dependency()
    {
        var one = _repo.Setting("One/appsettings.json", "https://a.invalid/");
        var two = _repo.Setting("Two/appsettings.json", "HTTPS://A.invalid:443");
        var otherKind = _repo.Setting("One/other.json", "https://a.invalid/", "service_uri");
        var otherStatus = _repo.Setting("One/third.json", "https://a.invalid/", status: "inferred");
        var otherPlace = _repo.Setting("One/fourth.json", "https://b.invalid/");

        _repo.Run();

        Assert.Equal(The(one), The(two));
        Assert.Equal(4, new[] { The(one), The(otherKind), The(otherStatus), The(otherPlace) }.Distinct().Count());
    }

    [Fact]
    public void Connection_strings_are_compared_by_server_and_database()
    {
        var one = _repo.Setting("One/appsettings.json", "Server=db.invalid;Database=Orders;Password=***", "connection_string");
        var two = _repo.Setting("Two/appsettings.json", "Data Source=DB.invalid,1433;Initial Catalog=Orders", "connection_string");

        _repo.Run();

        Assert.Equal(The(one), The(two));
    }

    [Fact]
    public void A_wholly_masked_value_stands_alone()
    {
        var one = _repo.Setting("One/appsettings.json", "***");
        var two = _repo.Setting("One/other.json", "***");

        _repo.Run();

        Assert.NotEqual(The(one), The(two));
    }

    [Fact]
    public void Configuration_and_source_are_never_one_dependency()
    {
        var setting = _repo.Setting("One/appsettings.json", "https://a.invalid/");
        var code = _repo.Source("One/A.cs", "https://a.invalid/");

        _repo.Run();

        Assert.NotEqual(The(setting), The(code));
        Assert.Equal(
            [("configuration", "other", false), ("source", "http-api", false)],
            _repo.Dependencies.Select(d => (d.Origin, d.Category, d.Unresolved)));
    }

    [Fact]
    public void An_unresolved_name_is_one_dependency_within_an_application_and_separate_across_them()
    {
        var first = _repo.Source("One/A.cs", unresolved: "API_URL");
        var second = _repo.Source("One/B.cs", unresolved: "API_URL");
        var elsewhere = _repo.Source("Two/A.cs", unresolved: "API_URL");

        _repo.Run();

        Assert.Equal(The(first), The(second));
        Assert.NotEqual(The(first), The(elsewhere));
        Assert.All(_repo.Dependencies, d => Assert.True(d.Unresolved));
    }

    [Fact]
    public void An_unassigned_unresolved_name_is_grouped_within_its_project_only()
    {
        _repo.Library("Other");
        var first = _repo.Source("Lib/A.cs", unresolved: "API_URL");
        var second = _repo.Source("Lib/B.cs", unresolved: "API_URL");
        var elsewhere = _repo.Source("Other/A.cs", unresolved: "API_URL");
        var loose = _repo.Source("loose/A.cs", unresolved: "API_URL");
        var looseToo = _repo.Source("loose/B.cs", unresolved: "API_URL");

        _repo.Run();

        Assert.Equal(The(first), The(second));
        Assert.NotEqual(The(first), The(elsewhere));
        Assert.NotEqual(The(loose), The(looseToo));
    }

    [Fact]
    public void A_setting_with_several_references_is_grouped_only_with_the_same_set()
    {
        var both = Unresolved("One/appsettings.json", Variable("HOST"), Variable("PORT"));
        var reordered = Unresolved("One/b.json", Variable("PORT"), Variable("HOST"));
        var one = Unresolved("One/c.json", Variable("HOST"));

        _repo.Run();

        Assert.Equal(The(both), The(reordered));
        Assert.NotEqual(The(both), The(one));
    }

    [Fact]
    public void A_setting_with_an_unnamed_reference_stands_alone()
    {
        var first = Unresolved("One/appsettings.json", Variable("HOST"), Variable(null));
        var second = Unresolved("One/b.json", Variable("HOST"), Variable(null));

        _repo.Run();

        Assert.NotEqual(The(first), The(second));
    }

    [Fact]
    public void Dependencies_are_sent_in_the_order_of_their_first_finding_configuration_first()
    {
        _repo.Source("One/A.cs", "https://second.invalid/");
        _repo.Setting("One/appsettings.json", "https://first.invalid/");
        _repo.Run();

        Assert.Equal(["configuration", "source"], _repo.Dependencies.Select(d => d.Origin));
    }
}
