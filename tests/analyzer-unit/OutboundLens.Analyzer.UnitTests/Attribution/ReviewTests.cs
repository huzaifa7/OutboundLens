using static OutboundLens.Analyzer.UnitTests.Attribution.AttributionHarness;

namespace OutboundLens.Analyzer.UnitTests.Attribution;

/// <summary>Spec User Story 4: what could not be decided is listed, with the reason.</summary>
public sealed class ReviewTests : IDisposable
{
    private const string Off = " Condition=\"'a'=='b'\"";

    private readonly AttributionHarness _repo = new();

    public void Dispose() => _repo.Dispose();

    private static string To(string library) => Reference($"..\\{library}\\{library}.csproj");

    [Theory]
    [InlineData("<Project><PropertyGroup>", "unreadable")]
    [InlineData("<Project Sdk=\"Microsoft.NET.Sdk\"><PropertyGroup><OutputType" + Off + ">Exe</OutputType></PropertyGroup></Project>", "conditional_output_type")]
    [InlineData("<Project Sdk=\"Microsoft.NET.Sdk\"><PropertyGroup><PackAsTool" + Off + ">true</PackAsTool></PropertyGroup></Project>", "conditional_tool_setting")]
    [InlineData("<Project Sdk=\"Microsoft.NET.Sdk\"><PropertyGroup><AzureFunctionsVersion" + Off + ">v4</AzureFunctionsVersion></PropertyGroup></Project>", "conditional_functions_setting")]
    [InlineData("<Project Sdk=\"Microsoft.NET.Sdk.Web\"><PropertyGroup><OutputType>Library</OutputType></PropertyGroup></Project>", "sdk_conflicts_with_output")]
    [InlineData("<Project><PropertyGroup><ProjectTypeGuids>{349c5851-65df-11da-9384-00065b232349b}</ProjectTypeGuids></PropertyGroup></Project>", "legacy_web_project")]
    [InlineData("<Project Sdk=\"Microsoft.NET.Sdk\"><Import Project=\"../shared.props\"/></Project>", "output_type_not_read")]
    [InlineData("<Project Sdk=\"Custom.Sdk\"/>", "unknown_project_type")]
    public void A_project_that_cannot_be_classified_is_listed_with_the_reason(string content, string reason)
    {
        _repo.Add("src/Unsure", content);

        _repo.Run();

        var review = Assert.Single(_repo.Reviews);
        Assert.Equal(("Unsure", "src/Unsure/Unsure.csproj", 0, reason), (review.Name, review.ProjectPath, review.WorkspaceFolder, review.Reason));
        Assert.Matches("^[0-9a-f]{32}$", review.Id);
        Assert.Empty(_repo.Applications);
    }

    [Fact]
    public void Review_projects_are_sent_after_applications_and_before_dependencies_in_path_order()
    {
        _repo.Undecided("b/Second").Undecided("a/First").Web("c/App");
        _repo.Source("c/App/A.cs");

        _repo.Run();

        Assert.Equal(["application", "review", "review", "dependency", "attribution"], _repo.Sent);
        Assert.Equal(["First", "Second"], _repo.Reviews.Select(r => r.Name));
    }

    [Fact]
    public void Tests_tools_and_libraries_are_not_listed_for_review()
    {
        _repo.Library("Lib").Tool("Tool").Add("Checks", Project(properties: "<IsTestProject>true</IsTestProject>"));

        _repo.Run();

        Assert.Empty(_repo.Reviews);
    }

    [Fact]
    public void An_unreadable_project_is_reported_and_makes_the_scan_partial()
    {
        _repo.Add("src/Broken", "<Project><PropertyGroup>").Web("src/App");

        _repo.Run();

        var diagnostic = Assert.Single(_repo.Diagnostics);
        Assert.Equal("scan.project_unreadable", diagnostic.Code);
        Assert.Equal("src/Broken/Broken.csproj", diagnostic.Location?.FilePath);
        Assert.False(_repo.Complete);
        Assert.Single(_repo.Applications);
    }

    [Fact]
    public void A_project_that_needs_review_for_another_reason_leaves_the_scan_complete()
    {
        _repo.Undecided("Unsure");

        _repo.Run();

        Assert.True(_repo.Complete);
        Assert.Empty(_repo.Diagnostics);
    }

    [Fact]
    public void A_folder_with_several_projects_that_includes_nothing_is_the_first_reason()
    {
        _repo.Library("Pair").File("Pair/Second.csproj", Project()).File("Pair/appsettings.json");
        var finding = _repo.Setting("Pair/appsettings.json");

        _repo.Run();

        Assert.Equal("unattributed several_projects_in_folder", _repo.UnassignedAs(finding));
    }

    [Theory]
    [InlineData(false, "project_needs_review")]
    [InlineData(true, "tooling_project")]
    public void An_owner_that_needs_review_or_is_a_tool_comes_before_a_library_that_includes_the_file(bool tool, string reason)
    {
        _ = tool ? _repo.Tool("Owner") : _repo.Undecided("Owner");
        _repo.Library("Lib", Include("../Owner/A.cs")).File("Owner/A.cs");
        var finding = _repo.Source("Owner/A.cs");

        _repo.Run();

        Assert.Equal($"unattributed {reason} Owner", _repo.UnassignedAs(finding));
    }

    [Theory]
    [InlineData(false, "project_needs_review")]
    [InlineData(true, "tooling_project")]
    public void A_file_without_an_owner_that_only_such_a_project_includes_gets_its_reason(bool tool, string reason)
    {
        _ = tool ? _repo.Tool("p/Includer", Include("../../loose/A.cs")) : _repo.Undecided("p/Includer", Include("../../loose/A.cs"));
        var finding = _repo.File("loose/A.cs").Source("loose/A.cs");

        _repo.Run();

        Assert.Equal($"unattributed {reason} Includer", _repo.UnassignedAs(finding));
    }

    [Fact]
    public void Needing_review_comes_before_being_a_tool()
    {
        _repo.Tool("p/Builder", Include("../../loose/A.cs")).Undecided("p/Unsure", Include("../../loose/A.cs")).File("loose/A.cs");
        var finding = _repo.Source("loose/A.cs");

        _repo.Run();

        Assert.Equal("unattributed project_needs_review Unsure", _repo.UnassignedAs(finding));
    }

    [Fact]
    public void A_library_that_includes_a_file_without_an_owner_speaks_for_it()
    {
        _repo.Library("p/Lib", Include("../../loose/A.cs")).Tool("p/Builder", Include("../../loose/A.cs")).File("loose/A.cs");
        var finding = _repo.Source("loose/A.cs");

        _repo.Run();

        Assert.Equal("unattributed library_not_referenced Lib", _repo.UnassignedAs(finding));
    }

    [Fact]
    public void Every_finding_ends_up_with_an_application_or_a_reason()
    {
        _repo.Web("App", To("Used")).Library("Used").Library("Unused").Tool("Tool").Undecided("Unsure");
        var findings = "App Used Unused Tool Unsure loose".Split(' ')
            .SelectMany(folder => new[] { _repo.Source($"{folder}/A.cs"), _repo.Setting($"{folder}/appsettings.json") })
            .ToList();

        _repo.Run();

        Assert.All(findings, id => Assert.True(_repo.OwnersOf(id).Count > 0 ^ _repo.UnassignedAs(id) is not null));
    }
}
