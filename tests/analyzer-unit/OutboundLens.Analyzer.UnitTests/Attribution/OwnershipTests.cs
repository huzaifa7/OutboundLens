using static OutboundLens.Analyzer.UnitTests.Attribution.AttributionHarness;

namespace OutboundLens.Analyzer.UnitTests.Attribution;

/// <summary>Attribution rules section 4: which projects a file belongs to.</summary>
public sealed class OwnershipTests : IDisposable
{
    private readonly AttributionHarness _repo = new();

    public void Dispose() => _repo.Dispose();

    [Fact]
    public void A_file_belongs_to_the_project_in_its_nearest_project_folder()
    {
        _repo.Web("Outer").Web("Outer/Inner").File("Outer/Sub/A.cs").File("Outer/Inner/Sub/B.cs");
        var outer = _repo.Source("Outer/Sub/A.cs");
        var inner = _repo.Source("Outer/Inner/Sub/B.cs");

        _repo.Run();

        Assert.Equal(["Outer own"], _repo.OwnersOf(outer));
        Assert.Equal(["Inner own"], _repo.OwnersOf(inner));
    }

    [Fact]
    public void Two_projects_in_a_folder_own_nothing_and_the_search_does_not_go_higher()
    {
        _repo.Web("Outer").Web("Outer/Pair").File("Outer/Pair/Second.csproj", Project("Microsoft.NET.Sdk.Web")).File("Outer/Pair/A.cs");
        var finding = _repo.Source("Outer/Pair/A.cs");

        _repo.Run();

        Assert.Equal("unattributed several_projects_in_folder", _repo.UnassignedAs(finding));
    }

    [Theory]
    [InlineData("Legacy.fsproj")]
    [InlineData("Legacy.vbproj")]
    public void A_project_in_another_language_stops_the_search(string file)
    {
        _repo.Web("Outer").File("Outer/Other/" + file, "<Project/>").File("Outer/Other/appsettings.json");
        var finding = _repo.Setting("Outer/Other/appsettings.json");

        _repo.Run();

        Assert.Equal("unattributed no_owning_project", _repo.UnassignedAs(finding));
    }

    [Fact]
    public void A_file_outside_every_project_has_no_owner()
    {
        _repo.Web("App").File("appsettings.json");
        var finding = _repo.Setting("appsettings.json");

        _repo.Run();

        Assert.Equal("unattributed no_owning_project", _repo.UnassignedAs(finding));
    }

    [Fact]
    public void A_file_removed_from_the_build_still_belongs_to_its_project()
    {
        _repo.Web("App", items: "<Compile Remove=\"A.cs\"/>").File("App/A.cs");
        var finding = _repo.Source("App/A.cs");

        _repo.Run();

        Assert.Equal(["App own"], _repo.OwnersOf(finding));
    }

    [Theory]
    [InlineData("<Compile Include=\"..\\Shared\\A.cs\"/>")]
    [InlineData("<Content Include=\"../Shared/A.cs\"/>")]
    [InlineData("<None Include=\"../Shared/A.cs\"/>")]
    [InlineData("<Compile Include=\"../Missing.cs;../Shared/A.cs\"/>")]
    [InlineData("<Compile Include=\"../Shared/*.cs\"/>")]
    [InlineData("<Compile Include=\"../Shared/?.cs\"/>")]
    [InlineData("<Compile Include=\"../**/A.cs\"/>")]
    [InlineData("<Compile Include=\"../Shared/**\"/>")]
    public void A_project_gets_the_files_it_includes_by_name_or_wildcard(string item)
    {
        _repo.Web("App", items: item).File("Shared/A.cs");
        var finding = _repo.Source("Shared/A.cs");

        _repo.Run();

        Assert.Equal(["App included"], _repo.OwnersOf(finding));
    }

    [Theory]
    [InlineData("<Compile Include=\"../Shared/*.cs\" Exclude=\"../Shared/A.cs\"/>")]
    [InlineData("<Compile Include=\"../Shared/**\" Exclude=\"../Shared/*.cs\"/>")]
    [InlineData("<Compile Include=\"../Shared/A.cs\" Condition=\"false\"/>")]
    [InlineData("<Compile Include=\"$(Shared)/A.cs\"/>")]
    [InlineData("<Compile Include=\"@(SharedFiles)\"/>")]
    [InlineData("<Compile Include=\"../Shared/*.cs\" Exclude=\"$(Skip)\"/>")]
    [InlineData("<Compile Include=\"../Shared/*.txt\"/>")]
    [InlineData("<Compile Include=\"../*.cs\"/>")]
    [InlineData("<Compile Remove=\"../Shared/A.cs\"/>")]
    [InlineData("<EmbeddedResource Include=\"../Shared/A.cs\"/>")]
    public void Excluded_uncertain_and_unrelated_items_include_nothing(string item)
    {
        _repo.Web("App", items: item).File("Shared/A.cs");
        var finding = _repo.Source("Shared/A.cs");

        _repo.Run();

        Assert.Empty(_repo.OwnersOf(finding));
    }

    [Fact]
    public void A_file_included_by_several_applications_belongs_to_each()
    {
        _repo.Web("One", items: Include("../Shared/A.cs")).Web("Two", items: Include("../Shared/*.cs")).File("Shared/A.cs");
        var finding = _repo.Source("Shared/A.cs");

        _repo.Run();

        Assert.Equal(["One included", "Two included"], _repo.OwnersOf(finding));
    }

    [Fact]
    public void A_project_can_include_a_file_of_another_workspace_folder()
    {
        _repo.Web("a/App", items: Include("../../b/Shared/A.cs")).File("b/Shared/A.cs");
        _repo.Folders = ["a", "b"];
        var finding = _repo.Source("Shared/A.cs", folder: 1);

        _repo.Run();

        Assert.Equal(["App included"], _repo.OwnersOf(finding));
    }

    [Fact]
    public void An_include_that_leaves_every_workspace_folder_is_ignored()
    {
        _repo.Web("a/App", items: Include("../../outside/A.cs")).File("outside/A.cs").File("a/A.cs");
        _repo.Folders = ["a"];
        var finding = _repo.Source("A.cs");

        _repo.Run();

        Assert.Empty(_repo.OwnersOf(finding));
    }

    [Fact]
    public void A_test_project_owns_and_includes_nothing()
    {
        _repo.Add("Checks", Project(properties: "<IsTestProject>true</IsTestProject>", items: Include("../Shared/A.cs")))
            .File("Checks/B.cs")
            .File("Shared/A.cs");
        var own = _repo.Source("Checks/B.cs");
        var included = _repo.Source("Shared/A.cs");

        _repo.Run();

        Assert.Equal("unattributed no_owning_project", _repo.UnassignedAs(own));
        Assert.Equal("unattributed no_owning_project", _repo.UnassignedAs(included));
    }
}
