using OutboundLens.Analyzer.Attribution;
using static OutboundLens.Analyzer.UnitTests.Attribution.AttributionHarness;

namespace OutboundLens.Analyzer.UnitTests.Attribution;

/// <summary>Spec FR-010a: the number of links between applications and findings is bounded.</summary>
public sealed class LimitTests : IDisposable
{
    private readonly AttributionHarness _repo = new();

    public LimitTests() => _repo.Web("One", Include("../Shared/A.cs")).Web("Two", Include("../Shared/A.cs")).File("Shared/A.cs");

    public void Dispose() => _repo.Dispose();

    [Fact]
    public void The_default_limit_is_100000()
    {
        Assert.Equal(100_000, new Attributor().MaxLinks);
    }

    [Fact]
    public void Reaching_the_limit_exactly_changes_nothing()
    {
        _repo.Attributor = new Attributor { MaxLinks = 3 };
        var both = _repo.Source("Shared/A.cs");
        var one = _repo.Source("One/A.cs");

        _repo.Run();

        Assert.Equal(["One included", "Two included"], _repo.OwnersOf(both));
        Assert.Equal(["One own"], _repo.OwnersOf(one));
        Assert.Empty(_repo.Diagnostics);
        Assert.True(_repo.Complete);
    }

    [Fact]
    public void A_finding_gets_all_its_links_or_none()
    {
        _repo.Attributor = new Attributor { MaxLinks = 2 };
        var one = _repo.Source("One/A.cs");
        var both = _repo.Source("Shared/A.cs");

        _repo.Run();

        Assert.Equal(["One own"], _repo.OwnersOf(one));
        Assert.Empty(_repo.OwnersOf(both));
        Assert.Equal("unattributed attribution_limit", _repo.UnassignedAs(both));
    }

    [Fact]
    public void Everything_after_the_first_finding_that_does_not_fit_is_left_out_even_if_it_would_fit()
    {
        _repo.Attributor = new Attributor { MaxLinks = 2 };
        var first = _repo.Source("One/A.cs");
        var tooBig = _repo.Source("Shared/A.cs");
        var small = _repo.Source("Two/A.cs");
        var another = _repo.Source("Two/B.cs");

        _repo.Run();

        Assert.Equal(["One own"], _repo.OwnersOf(first));
        Assert.All([tooBig, small, another], id => Assert.Equal("unattributed attribution_limit", _repo.UnassignedAs(id)));
    }

    [Fact]
    public void A_finding_no_application_has_keeps_its_own_reason()
    {
        _repo.Attributor = new Attributor { MaxLinks = 0 };
        var owned = _repo.Source("One/A.cs");
        var loose = _repo.Source("loose/A.cs");

        _repo.Run();

        Assert.Equal("unattributed attribution_limit", _repo.UnassignedAs(owned));
        Assert.Equal("unattributed no_owning_project", _repo.UnassignedAs(loose));
    }

    /// <summary>Two files declare the setting, so the code that reads it is linked to two dependencies.</summary>
    private (string First, string Second, string Reading) ReadOfASettingDeclaredTwice() =>
    (
        _repo.Setting("One/appsettings.json", "https://a.invalid/", key: "Api:Url"),
        _repo.Setting("One/appsettings.Development.json", "https://b.invalid/", key: "Api:Url"),
        _repo.Reads("One/A.cs", "Api:Url")
    );

    [Fact]
    public void Each_dependency_a_reference_is_matched_to_is_a_link()
    {
        _repo.Attributor = new Attributor { MaxLinks = 4 };
        var (first, second, reading) = ReadOfASettingDeclaredTwice();

        _repo.Run();

        Assert.Equal(2, _repo.DependenciesOf(reading).Count);
        Assert.All([first, second], id => Assert.Equal(["One own"], _repo.OwnersOf(id)));
        Assert.True(_repo.Complete);
    }

    [Fact]
    public void A_matched_reference_gets_all_its_matches_or_none()
    {
        _repo.Attributor = new Attributor { MaxLinks = 3 };
        var (_, _, reading) = ReadOfASettingDeclaredTwice();

        _repo.Run();

        Assert.Empty(_repo.OwnersOf(reading));
        Assert.Equal("unattributed attribution_limit", _repo.UnassignedAs(reading));
        Assert.DoesNotContain(_repo.Attributions, a => a.MatchedBySettingName);
        Assert.False(_repo.Complete);
    }

    [Fact]
    public void A_scan_cancelled_before_grouping_sends_no_dependency()
    {
        using var cancellation = new CancellationTokenSource();
        _repo.CancelOnApplication = cancellation;
        _repo.Source("One/A.cs");

        Assert.ThrowsAny<OperationCanceledException>(() => _repo.Run());

        Assert.Empty(_repo.Dependencies);
        Assert.Empty(_repo.Attributions);
        Assert.Empty(_repo.Unassigned);
    }

    [Fact]
    public void The_limit_is_reported_once_and_makes_the_scan_partial()
    {
        _repo.Attributor = new Attributor { MaxLinks = 0 };
        _repo.Source("One/A.cs");
        _repo.Source("Two/A.cs");

        _repo.Run();

        Assert.Equal("scan.attribution_limit_reached", Assert.Single(_repo.Diagnostics).Code);
        Assert.False(_repo.Complete);
    }
}
