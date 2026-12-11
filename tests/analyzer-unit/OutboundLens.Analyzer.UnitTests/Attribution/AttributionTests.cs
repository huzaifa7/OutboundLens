using static OutboundLens.Analyzer.UnitTests.Attribution.AttributionHarness;

namespace OutboundLens.Analyzer.UnitTests.Attribution;

/// <summary>Attribution rules section 5: who gets a finding, and why nobody does.</summary>
public sealed class AttributionTests : IDisposable
{
    private readonly AttributionHarness _repo = new();

    public void Dispose() => _repo.Dispose();

    [Fact]
    public void A_finding_in_an_applications_own_file_is_attributed_to_it()
    {
        _repo.Web("App").Web("Other");
        var setting = _repo.Setting("App/appsettings.json");
        var code = _repo.Source("App/A.cs");

        _repo.Run();

        Assert.Equal(["App own"], _repo.OwnersOf(setting));
        Assert.Equal(["App own"], _repo.OwnersOf(code));
        Assert.Empty(_repo.Unassigned);
    }

    [Fact]
    public void An_applications_own_file_counts_as_own_even_if_it_also_includes_it()
    {
        _repo.Web("App", items: Include("A.cs"));
        var finding = _repo.Source("App/A.cs");

        _repo.Run();

        Assert.Equal(["App own"], _repo.OwnersOf(finding));
    }

    [Theory]
    [InlineData(true)]
    [InlineData(false)]
    public void An_application_that_includes_a_file_of_a_tool_or_an_undecided_project_gets_it(bool tool)
    {
        _repo.Web("App", items: Include("../Owner/A.cs")).File("Owner/A.cs");
        _ = tool ? _repo.Tool("Owner") : _repo.Undecided("Owner");
        var finding = _repo.Source("Owner/A.cs");

        _repo.Run();

        Assert.Equal(["App included"], _repo.OwnersOf(finding));
        Assert.Null(_repo.UnassignedAs(finding));
    }

    [Fact]
    public void Relationship_records_are_split_by_how_they_were_established()
    {
        _repo.Web("App", items: Include("../Shared/A.cs")).File("Shared/A.cs");
        var own = _repo.Source("App/A.cs", "https://same.invalid/");
        var included = _repo.Source("Shared/A.cs", "https://same.invalid/");

        _repo.Run();

        Assert.Single(_repo.Dependencies);
        Assert.Equal([("own", own), ("included", included)], _repo.Attributions.Select(a => (a.Via, a.FindingIds.Single())));
    }

    [Fact]
    public void A_record_holds_at_most_100_findings()
    {
        _repo.Web("App");
        var ids = Enumerable.Range(0, 250).Select(_ => _repo.Source("App/A.cs")).ToList();

        _repo.Run();

        Assert.Equal([100, 100, 50], _repo.Attributions.Select(a => a.FindingIds.Count));
        Assert.Equal(ids, _repo.Attributions.SelectMany(a => a.FindingIds));
    }

    [Fact]
    public void Applications_are_sent_first_then_dependencies_then_records()
    {
        _repo.Web("App");
        _repo.Source("App/A.cs");
        _repo.Source("loose/A.cs", "https://b.invalid/");

        _repo.Run();

        Assert.Equal(["application", "dependency", "dependency", "attribution", "unassigned"], _repo.Sent);
    }

    [Fact]
    public void A_finding_of_a_tool_is_unattributed_and_names_it()
    {
        _repo.Tool("Migrator");
        var finding = _repo.Source("Migrator/A.cs");

        _repo.Run();

        Assert.Equal("unattributed tooling_project Migrator", _repo.UnassignedAs(finding));
    }

    [Fact]
    public void A_finding_of_a_project_needing_review_is_unattributed_and_names_it()
    {
        _repo.Undecided("Unsure");
        var finding = _repo.Source("Unsure/A.cs");

        _repo.Run();

        Assert.Equal("unattributed project_needs_review Unsure", _repo.UnassignedAs(finding));
    }

    [Fact]
    public void A_repository_with_no_project_files_leaves_everything_unattributed()
    {
        var finding = _repo.File("A.cs").Source("A.cs");

        _repo.Run();

        Assert.Empty(_repo.Applications);
        Assert.Equal("unattributed no_owning_project", _repo.UnassignedAs(finding));
        Assert.True(_repo.Complete);
    }
}
