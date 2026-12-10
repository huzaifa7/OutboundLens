using OutboundLens.Analyzer.Source.Projects;
using OutboundLens.Analyzer.UnitTests.Configuration;

namespace OutboundLens.Analyzer.UnitTests.Source;

/// <summary>What a project file tells the source scan (specs/003-source-code-discovery/research.md R4).</summary>
public sealed class ProjectModelTests : IDisposable
{
    private readonly TempTree _tree = new();
    private readonly List<string> _paths = [];

    public void Dispose() => _tree.Dispose();

    private void Add(string path, string content = "")
    {
        _tree.Add(path, content);
        _paths.Add(path);
    }

    private void Project(string path, string body = "", string sdk = "Microsoft.NET.Sdk") =>
        Add(path, $"""<Project Sdk="{sdk}">{body}</Project>""");

    private IReadOnlyList<ProjectModel> Read() => ProjectReader.Read(_tree.Root, _paths);

    private ProjectModel Single(string projectPath) => Assert.Single(Read(), p => p.ProjectPath == projectPath);

    private static string Properties(string body) => $"<PropertyGroup>{body}</PropertyGroup>";

    private static string Items(string body) => $"<ItemGroup>{body}</ItemGroup>";

    private const string Implicit = "<ImplicitUsings>enable</ImplicitUsings>";

    [Fact]
    public void A_file_belongs_to_the_project_in_the_nearest_folder_above_it()
    {
        Project("src/Api/Api.csproj");
        Project("src/Api/Plugins/Plugins.csproj");
        Add("src/Api/Program.cs");
        Add("src/Api/Clients/Orders.cs");
        Add("src/Api/Plugins/Deep/Plugin.cs");

        Assert.Equal(["src/Api/Clients/Orders.cs", "src/Api/Program.cs"], Single("src/Api/Api.csproj").Files);
        Assert.Equal(["src/Api/Plugins/Deep/Plugin.cs"], Single("src/Api/Plugins/Plugins.csproj").Files);
    }

    [Fact]
    public void Files_with_no_project_form_one_project_of_their_own()
    {
        Project("src/Api/Api.csproj");
        Add("scripts/Tool.cs");
        Add("Loose.cs");

        var loose = Assert.Single(Read(), p => p.ProjectPath is null);

        Assert.Equal(["Loose.cs", "scripts/Tool.cs"], loose.Files);
        Assert.Empty(loose.ImportedNamespaces);
        Assert.False(loose.IsTest);
    }

    [Fact]
    public void Two_projects_in_one_folder_never_both_own_a_file()
    {
        Project("A.csproj");
        Project("B.csproj");
        Add("Code.cs");

        Assert.Single(Read(), p => p.Files.Contains("Code.cs"));
    }

    [Theory]
    [InlineData("Microsoft.NET.Sdk", "System.Net.Http", "Microsoft.Extensions.Hosting")]
    [InlineData("Microsoft.NET.Sdk.Web", "Microsoft.AspNetCore.Builder", "System.Data")]
    [InlineData("Microsoft.NET.Sdk.Worker", "Microsoft.Extensions.Hosting", "Microsoft.AspNetCore.Builder")]
    public void Implicit_usings_follow_the_sdk(string sdk, string imported, string notImported)
    {
        Project("App.csproj", Properties(Implicit), sdk);

        var namespaces = Single("App.csproj").ImportedNamespaces;

        Assert.Contains("System", namespaces);
        Assert.Contains("System.Net.Http", namespaces);
        Assert.Contains(imported, namespaces);
        Assert.DoesNotContain(notImported, namespaces);
    }

    [Theory]
    [InlineData("")]
    [InlineData("<ImplicitUsings>disable</ImplicitUsings>")]
    public void Without_implicit_usings_nothing_is_imported(string property)
    {
        Project("App.csproj", Properties(property));

        Assert.Empty(Single("App.csproj").ImportedNamespaces);
    }

    [Fact]
    public void Implicit_usings_can_come_from_the_nearest_directory_build_props()
    {
        Add("Directory.Build.props", $"<Project>{Properties("<ImplicitUsings>disable</ImplicitUsings>")}</Project>");
        Add("src/Directory.Build.props", $"<Project>{Properties("<ImplicitUsings>true</ImplicitUsings>")}</Project>");
        Project("src/App/App.csproj");

        Assert.Contains("System.Net.Http", Single("src/App/App.csproj").ImportedNamespaces);
    }

    [Fact]
    public void The_project_file_overrides_directory_build_props()
    {
        Add("Directory.Build.props", $"<Project>{Properties(Implicit)}</Project>");
        Project("App.csproj", Properties("<ImplicitUsings>disable</ImplicitUsings>"));

        Assert.Empty(Single("App.csproj").ImportedNamespaces);
    }

    [Fact]
    public void Using_items_add_namespaces_but_aliases_and_static_usings_do_not()
    {
        Add("Directory.Build.props", $"<Project>{Items("<Using Include=\"StackExchange.Redis\" />")}</Project>");
        Project("App.csproj", Items("""<Using Include="Azure.Storage.Blobs" /><Using Include="A.B" Alias="C" /><Using Include="System.Math" Static="true" />"""));

        Assert.Equal(["Azure.Storage.Blobs", "StackExchange.Redis"], Single("App.csproj").ImportedNamespaces.Order(StringComparer.Ordinal));
    }

    [Fact]
    public void Project_references_are_resolved_to_projects_in_the_folder()
    {
        Project("src/Lib/Lib.csproj");
        Project("src/Api/Api.csproj", Items("""<ProjectReference Include="..\Lib\Lib.csproj" /><ProjectReference Include="../Gone/Gone.csproj" />"""));

        Assert.Equal(["src/Lib/Lib.csproj"], Single("src/Api/Api.csproj").References);
    }

    [Fact]
    public void A_literal_compile_include_inside_the_folder_is_followed()
    {
        Add("shared/Endpoints.cs");
        Add("shared/Other.cs");
        Project("src/Api/Api.csproj", Items("""<Compile Include="..\..\shared\Endpoints.cs;../../shared/Other.cs" />"""));

        Assert.Equal(["shared/Endpoints.cs", "shared/Other.cs"], Single("src/Api/Api.csproj").IncludedFiles);
    }

    [Theory]
    [InlineData("../../outside.cs")]
    [InlineData("/etc/outside.cs")]
    [InlineData("C:\\outside.cs")]
    [InlineData("**/*.cs")]
    [InlineData("$(SharedDir)/Endpoints.cs")]
    [InlineData("@(Shared)")]
    [InlineData("missing.cs")]
    [InlineData("")]
    public void A_compile_include_that_is_not_a_literal_file_in_the_folder_is_ignored(string include)
    {
        Add("shared/Endpoints.cs");
        Project("src/Api.csproj", Items($"""<Compile Include="{include}" />"""));

        Assert.Empty(Single("src/Api.csproj").IncludedFiles);
    }

    [Theory]
    [InlineData("<Project><PropertyGroup>")]
    [InlineData("""<!DOCTYPE Project [<!ENTITY x SYSTEM "file:///etc/passwd">]><Project><PropertyGroup><ImplicitUsings>enable</ImplicitUsings></PropertyGroup></Project>""")]
    [InlineData("not xml")]
    [InlineData("")]
    public void A_malformed_or_dtd_bearing_project_file_still_owns_its_files_and_declares_nothing(string content)
    {
        Add("App.csproj", content);
        Add("Code.cs");

        var project = Single("App.csproj");

        Assert.Equal(["Code.cs"], project.Files);
        Assert.Empty(project.ImportedNamespaces);
        Assert.Empty(project.References);
        Assert.Empty(project.IncludedFiles);
    }

    [Fact]
    public void A_test_project_is_marked()
    {
        Project("tests/App.Tests.csproj", Items("""<PackageReference Include="xunit" />"""));
        Project("src/App.csproj");

        Assert.True(Single("tests/App.Tests.csproj").IsTest);
        Assert.False(Single("src/App.csproj").IsTest);
    }
}
