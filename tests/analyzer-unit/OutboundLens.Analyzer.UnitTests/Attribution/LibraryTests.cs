using static OutboundLens.Analyzer.UnitTests.Attribution.AttributionHarness;

namespace OutboundLens.Analyzer.UnitTests.Attribution;

/// <summary>Attribution rules sections 3 and 5: what reaches an application through a library.</summary>
public sealed class LibraryTests : IDisposable
{
    private readonly AttributionHarness _repo = new();

    public void Dispose() => _repo.Dispose();

    private static string To(string library) => Reference($"..\\{library}\\{library}.csproj");

    [Fact]
    public void A_librarys_source_finding_reaches_every_application_that_references_it()
    {
        _repo.Library("Lib").Web("One", To("Lib")).Web("Two", To("Lib")).Web("Three");
        var finding = _repo.Source("Lib/A.cs");

        _repo.Run();

        Assert.Equal(["One library Lib", "Two library Lib"], _repo.OwnersOf(finding));
        Assert.Null(_repo.UnassignedAs(finding));
    }

    [Fact]
    public void A_library_is_reached_through_other_libraries()
    {
        _repo.Library("Deep").Library("Middle", To("Deep")).Web("App", To("Middle"));
        var finding = _repo.Source("Deep/A.cs");

        _repo.Run();

        Assert.Equal(["App library Deep"], _repo.OwnersOf(finding));
    }

    [Theory]
    [InlineData("application")]
    [InlineData("tool")]
    [InlineData("undecided")]
    public void The_way_to_a_library_passes_only_through_libraries(string between)
    {
        _repo.Library("Lib").Web("App", To("Between"));
        _ = between switch
        {
            "application" => _repo.Web("Between", To("Lib")),
            "tool" => _repo.Tool("Between", To("Lib")),
            _ => _repo.Undecided("Between", To("Lib")),
        };
        var finding = _repo.Source("Lib/A.cs");

        _repo.Run();

        Assert.DoesNotContain("App library Lib", _repo.OwnersOf(finding));
    }

    [Fact]
    public void A_cycle_of_references_is_followed_once()
    {
        _repo.Library("First", To("Second")).Library("Second", To("First")).Web("App", To("First"));
        var first = _repo.Source("First/A.cs");
        var second = _repo.Source("Second/A.cs");

        _repo.Run();

        Assert.Equal(["App library First"], _repo.OwnersOf(first));
        Assert.Equal(["App library Second"], _repo.OwnersOf(second));
    }

    [Theory]
    [InlineData("<ProjectReference Include=\"../Lib/Lib.csproj\" Condition=\"false\"/>")]
    [InlineData("<ProjectReference Include=\"$(Libraries)/Lib/Lib.csproj\"/>")]
    [InlineData("<ProjectReference Include=\"../Lib/Lib.csproj\" ReferenceOutputAssembly=\"false\"/>")]
    [InlineData("<ProjectReference Include=\"../Lib/Lib.csproj\"><ReferenceOutputAssembly>False</ReferenceOutputAssembly></ProjectReference>")]
    [InlineData("<ProjectReference Include=\"../Lib/Lib.csproj\" OutputItemType=\"Analyzer\"/>")]
    [InlineData("<ProjectReference Include=\"../Lib/Lib.csproj\"><OutputItemType>analyzer</OutputItemType></ProjectReference>")]
    [InlineData("<PackageReference Include=\"Lib\"/>")]
    [InlineData("<Reference Include=\"Lib\"><HintPath>../Lib/bin/Lib.dll</HintPath></Reference>")]
    public void Only_a_certain_project_reference_that_brings_the_assembly_connects_projects(string item)
    {
        _repo.Library("Lib").Web("App", item);
        var finding = _repo.Source("Lib/A.cs");

        _repo.Run();

        Assert.Empty(_repo.OwnersOf(finding));
        Assert.Empty(_repo.Diagnostics);
    }

    [Theory]
    [InlineData("../Lib/Lib.csproj")]
    [InlineData("../Missing.csproj;../Lib/Lib.csproj")]
    public void A_reference_may_be_written_with_either_separator_or_in_a_list(string include)
    {
        _repo.Library("Lib").Web("App", Reference(include));
        var finding = _repo.Source("Lib/A.cs");

        _repo.Run();

        Assert.Equal(["App library Lib"], _repo.OwnersOf(finding));
    }

    [Fact]
    public void A_reference_to_a_project_that_is_not_there_is_reported_and_ignored()
    {
        _repo.Web("App", To("Gone"));

        _repo.Run();

        var diagnostic = Assert.Single(_repo.Diagnostics);
        Assert.Equal("scan.project_reference_missing", diagnostic.Code);
        Assert.Equal("App/App.csproj", diagnostic.Location?.FilePath);
        Assert.Equal(0, diagnostic.WorkspaceFolder);
        Assert.True(_repo.Complete);
    }

    [Fact]
    public void A_reference_to_a_project_in_another_language_is_not_missing()
    {
        _repo.Web("App", Reference("../Other/Other.fsproj")).File("Other/Other.fsproj", "<Project/>");

        _repo.Run();

        Assert.Empty(_repo.Diagnostics);
    }

    [Fact]
    public void A_reference_can_lead_to_another_workspace_folder()
    {
        _repo.Web("a/App", Reference("../../b/Lib/Lib.csproj")).Library("b/Lib");
        _repo.Folders = ["a", "b"];
        var finding = _repo.Source("Lib/A.cs", folder: 1);

        _repo.Run();

        Assert.Equal(["App library Lib"], _repo.OwnersOf(finding));
    }

    [Fact]
    public void A_librarys_configuration_is_not_passed_to_the_applications_that_reference_it()
    {
        _repo.Library("Lib").Web("App", To("Lib"));
        var finding = _repo.Setting("Lib/appsettings.json");

        _repo.Run();

        Assert.Empty(_repo.OwnersOf(finding));
        Assert.Equal("unattributed library_configuration Lib", _repo.UnassignedAs(finding));
    }

    [Fact]
    public void An_application_that_includes_a_librarys_configuration_gets_it()
    {
        _repo.Library("Lib").Web("App", To("Lib") + "<None Include=\"../Lib/appsettings.json\"/>").File("Lib/appsettings.json");
        var finding = _repo.Setting("Lib/appsettings.json");

        _repo.Run();

        Assert.Equal(["App included"], _repo.OwnersOf(finding));
    }

    [Fact]
    public void A_library_that_two_projects_reference_but_no_application_reaches_is_shared()
    {
        _repo.Library("Common").Library("One", To("Common")).Tool("Two", To("Common"));
        var finding = _repo.Source("Common/A.cs");

        _repo.Run();

        Assert.Equal("shared library_shared Common", _repo.UnassignedAs(finding));
    }

    [Theory]
    [InlineData(false)]
    [InlineData(true)]
    public void A_library_with_at_most_one_referrer_that_is_not_a_test_is_not_referenced(bool withLibrary)
    {
        _repo.Library("Lib").Add("Checks", Project(properties: "<IsTestProject>true</IsTestProject>", items: To("Lib")));
        _repo.Add("MoreChecks", Project(properties: "<IsTestProject>true</IsTestProject>", items: To("Lib")));
        if (withLibrary)
        {
            _repo.Library("Other", To("Lib") + To("Lib"));
        }

        var finding = _repo.Source("Lib/A.cs");

        _repo.Run();

        Assert.Equal("unattributed library_not_referenced Lib", _repo.UnassignedAs(finding));
    }

    [Fact]
    public void An_application_reached_in_several_ways_gets_a_finding_once()
    {
        _repo.Library("Zed", Include("../Shared/A.cs")).Library("Alpha", Include("../Shared/A.cs"))
            .Web("Both", To("Zed") + To("Alpha"))
            .Web("Direct", To("Zed") + Include("../Shared/A.cs"))
            .File("Shared/A.cs");
        var finding = _repo.Source("Shared/A.cs");

        _repo.Run();

        Assert.Equal(["Both library Alpha", "Direct included"], _repo.OwnersOf(finding));
    }

    [Fact]
    public void An_application_gets_its_own_library_file_as_its_own()
    {
        _repo.Library("Lib", Include("../App/A.cs")).Web("App", To("Lib")).File("App/A.cs");
        var finding = _repo.Source("App/A.cs");

        _repo.Run();

        Assert.Equal(["App own"], _repo.OwnersOf(finding));
    }

    [Fact]
    public void An_unresolved_name_in_a_library_is_a_separate_dependency_of_each_application()
    {
        _repo.Library("Lib").Web("One", To("Lib")).Web("Two", To("Lib"));
        var finding = _repo.Source("Lib/A.cs", unresolved: "API_URL");

        _repo.Run();

        Assert.Equal(2, _repo.DependenciesOf(finding).Count);
    }
}
