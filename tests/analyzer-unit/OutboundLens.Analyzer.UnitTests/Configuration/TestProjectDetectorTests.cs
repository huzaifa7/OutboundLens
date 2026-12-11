using OutboundLens.Analyzer.Configuration.Files;

namespace OutboundLens.Analyzer.UnitTests.Configuration;

/// <summary>The test-project rule, including what a project receives from shared files (F3 FR-003a, research R11).</summary>
public sealed class TestProjectDetectorTests : IDisposable
{
    private const string Library = """<Project Sdk="Microsoft.NET.Sdk"/>""";

    private readonly TempTree _tree = new();

    public void Dispose() => _tree.Dispose();

    private bool IsTest(string project, string? root = null) =>
        TestProjectDetector.IsTestProject(
            new FileInfo(Path.Combine(_tree.Root, project)),
            root is null ? _tree.Root : Path.Combine(_tree.Root, root));

    private static string Props(string item, string attributes = "") =>
        $"<Project><ItemGroup{attributes}>{item}</ItemGroup></Project>";

    [Theory]
    [InlineData("""<Project><ItemGroup><PackageReference Include="xunit.v3"/></ItemGroup></Project>""")]
    [InlineData("""<Project><PropertyGroup><IsTestProject>true</IsTestProject></PropertyGroup></Project>""")]
    [InlineData("""<Project Sdk="MSTest.Sdk/3.0.0"/>""")]
    [InlineData("""<Project><PropertyGroup><ProjectTypeGuids>{3AC096D0-A1C2-E12C-1390-A8335801FDAB};{FAE04EC0-301F-11D3-BF4B-00C04F79EFBC}</ProjectTypeGuids></PropertyGroup></Project>""")]
    [InlineData("""<Project><PropertyGroup><ProjectTypeGuids>{3ac096d0-a1c2-e12c-1390-a8335801fdab}</ProjectTypeGuids></PropertyGroup></Project>""")]
    public void A_project_that_declares_tests_itself_is_a_test_project(string content)
    {
        _tree.Add("A/A.csproj", content);

        Assert.True(IsTest("A/A.csproj"));
    }

    [Theory]
    [InlineData("Directory.Build.props", """<PackageReference Include="xunit"/>""")]
    [InlineData("Directory.Build.props", """<PackageReference Include="MICROSOFT.NET.TEST.SDK"/>""")]
    [InlineData("Directory.Packages.props", """<GlobalPackageReference Include="NUnit" Version="4.0.0"/>""")]
    public void A_test_package_from_a_shared_file_counts(string file, string item)
    {
        _tree.Add("tests/" + file, Props(item));
        _tree.Add("tests/A/A.csproj", Library);

        Assert.True(IsTest("tests/A/A.csproj"));
    }

    [Theory]
    [InlineData("Directory.Build.props", """<PackageReference Include="xunit" Condition="'$(IsTests)' == 'true'"/>""", "")]
    [InlineData("Directory.Build.props", """<PackageReference Include="xunit"/>""", " Condition=\"'$(IsTests)' == 'true'\"")]
    [InlineData("Directory.Packages.props", """<GlobalPackageReference Include="xunit"/>""", " Condition=\"false\"")]
    [InlineData("Directory.Build.props", """<PackageReference Include="Serilog"/>""", "")]
    [InlineData("Directory.Build.props", """<GlobalPackageReference Include="xunit"/>""", "")]
    [InlineData("Directory.Packages.props", """<PackageVersion Include="xunit" Version="2.0.0"/>""", "")]
    [InlineData("Directory.Packages.props", """<PackageReference Include="xunit"/>""", "")]
    public void A_conditional_or_unrelated_item_in_a_shared_file_changes_nothing(string file, string item, string attributes)
    {
        _tree.Add(file, Props(item, attributes));
        _tree.Add("A/A.csproj", Library);

        Assert.False(IsTest("A/A.csproj"));
    }

    [Fact]
    public void Only_the_nearest_shared_file_of_each_name_is_read()
    {
        _tree.Add("Directory.Build.props", Props("""<PackageReference Include="xunit"/>"""));
        _tree.Add("src/Directory.Build.props", "<Project/>");
        _tree.Add("src/A/A.csproj", Library);

        Assert.False(IsTest("src/A/A.csproj"));
    }

    [Fact]
    public void A_shared_file_above_the_workspace_folder_is_not_read()
    {
        _tree.Add("Directory.Build.props", Props("""<PackageReference Include="xunit"/>"""));
        _tree.Add("work/A/A.csproj", Library);

        Assert.False(IsTest("work/A/A.csproj", root: "work"));
        Assert.True(IsTest("work/A/A.csproj"));
    }

    [Fact]
    public void A_broken_shared_file_changes_nothing()
    {
        _tree.Add("Directory.Build.props", "<Project>");
        _tree.Add("A/A.csproj", Library);

        Assert.False(IsTest("A/A.csproj"));
    }
}
