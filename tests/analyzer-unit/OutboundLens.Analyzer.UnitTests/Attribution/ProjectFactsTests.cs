using OutboundLens.Analyzer.Attribution.Projects;
using OutboundLens.Analyzer.UnitTests.Configuration;

namespace OutboundLens.Analyzer.UnitTests.Attribution;

/// <summary>Attribution rules section 1: what is read from a project and the shared files around it.</summary>
public sealed class ProjectFactsTests : IDisposable
{
    private readonly TempTree _tree = new();

    public void Dispose() => _tree.Dispose();

    private ProjectFacts Read(string content, string path = "src/A/A.csproj")
    {
        _tree.Add(path, content);
        return ProjectFactsReader.Read(_tree.Root, path);
    }

    private static string Project(string body, string attributes = " Sdk=\"Microsoft.NET.Sdk\"") => $"<Project{attributes}>{body}</Project>";

    private static string Props(string properties) => Project($"<PropertyGroup>{properties}</PropertyGroup>", string.Empty);

    private static string Items(string items) => Project($"<ItemGroup>{items}</ItemGroup>", string.Empty);

    [Theory]
    [InlineData("<Project Sdk=\"Microsoft.NET.Sdk.Web\"/>", "Microsoft.NET.Sdk.Web")]
    [InlineData("<Project Sdk=\"Microsoft.NET.Sdk.Web/8.0.1\"/>", "Microsoft.NET.Sdk.Web")]
    [InlineData("<Project Sdk=\"Microsoft.NET.Sdk; Aspire.AppHost.Sdk/9.0.0\"/>", "Aspire.AppHost.Sdk")]
    [InlineData("<Project><Sdk Name=\"Microsoft.NET.Sdk.Worker\" Version=\"1.0.0\"/></Project>", "Microsoft.NET.Sdk.Worker")]
    [InlineData("<Project Sdk=\"MICROSOFT.NET.SDK.WEB\"/>", "Microsoft.NET.Sdk.Web")]
    public void The_sdk_is_read_in_every_form(string content, string sdk)
    {
        Assert.Contains(sdk, Read(content).Sdks);
    }

    [Fact]
    public void A_legacy_project_has_no_sdk_and_is_read_whatever_its_namespace()
    {
        var facts = Read(Project(
            "<PropertyGroup><OutputType>Exe</OutputType></PropertyGroup>",
            " xmlns=\"http://schemas.microsoft.com/developer/msbuild/2003\""));

        Assert.True(facts.IsReadable);
        Assert.Empty(facts.Sdks);
        Assert.Equal("Exe", facts.Property("outputtype")?.Value);
    }

    [Fact]
    public void A_file_that_cannot_be_read_is_not_readable()
    {
        Assert.False(Read("<Project>").IsReadable);
    }

    [Fact]
    public void A_property_is_inherited_from_the_nearest_shared_settings_and_the_projects_own_value_wins()
    {
        _tree.Add("Directory.Build.props", Props("<OutputType>WinExe</OutputType><UseWPF>true</UseWPF>"));
        _tree.Add("src/Directory.Build.props", Props("<OutputType>Exe</OutputType><PackAsTool>true</PackAsTool>"));

        var inherited = Read(Project(string.Empty));
        var own = Read(Project("<PropertyGroup><OutputType>Library</OutputType></PropertyGroup>"), "src/B/B.csproj");

        Assert.Equal("Exe", inherited.Property("OutputType")?.Value);
        Assert.Null(inherited.Property("UseWPF"));
        Assert.Equal("Library", own.Property("OutputType")?.Value);
        Assert.Equal("true", own.Property("PackAsTool")?.Value);
    }

    [Theory]
    [InlineData("<PropertyGroup><OutputType Condition=\"'a'=='b'\">Exe</OutputType></PropertyGroup>")]
    [InlineData("<PropertyGroup Condition=\"'a'=='b'\"><OutputType>Exe</OutputType></PropertyGroup>")]
    [InlineData("<PropertyGroup><OutputType>$(Kind)</OutputType></PropertyGroup>")]
    [InlineData("<Choose><When Condition=\"true\"><PropertyGroup><OutputType>Exe</OutputType></PropertyGroup></When></Choose>")]
    [InlineData("<PropertyGroup><OutputType>Library</OutputType><OutputType Condition=\"true\">Exe</OutputType></PropertyGroup>")]
    public void A_property_that_depends_on_a_condition_or_variable_is_uncertain(string body)
    {
        Assert.True(Read(Project(body)).Property("OutputType")?.IsUncertain);
    }

    [Fact]
    public void A_later_unconditional_value_settles_the_property()
    {
        var facts = Read(Project("<PropertyGroup><OutputType Condition=\"true\">Exe</OutputType><OutputType>Library</OutputType></PropertyGroup>"));

        Assert.Equal(("Library", false), (facts.Property("OutputType")!.Value.Value, facts.Property("OutputType")!.Value.IsUncertain));
    }

    [Fact]
    public void A_property_set_inside_a_target_is_not_the_projects()
    {
        var facts = Read(Project("<Target Name=\"T\"><PropertyGroup><OutputType>Exe</OutputType></PropertyGroup></Target>"));

        Assert.Null(facts.Property("OutputType"));
    }

    [Fact]
    public void Packages_come_from_the_project_and_unconditionally_from_the_shared_files()
    {
        _tree.Add("Directory.Build.props", Items(
            "<PackageReference Include=\"FromProps\" Version=\"$(V)\"/><PackageReference Include=\"Conditional\" Condition=\"true\"/>"));
        _tree.Add("Directory.Packages.props", Items(
            "<GlobalPackageReference Include=\"FromPackages\"/><GlobalPackageReference Include=\"$(Name)\"/><PackageVersion Include=\"OnlyAVersion\"/>"));

        var facts = Read(Project("<ItemGroup><PackageReference Include=\"Own\"/><PackageReference Include=\"OwnConditional\" Condition=\"true\"/></ItemGroup>"));

        Assert.Equal(["FromPackages", "FromProps", "Own", "OwnConditional"], facts.Packages.Order(StringComparer.Ordinal));
        Assert.Contains("fromprops", facts.Packages);
    }

    [Fact]
    public void An_import_is_noted()
    {
        Assert.True(Read(Project("<Import Project=\"../common.props\"/>")).HasImport);
        Assert.False(Read(Project(string.Empty), "src/B/B.csproj").HasImport);
    }

    [Theory]
    [InlineData("<PropertyGroup><OutputType>Exe</OutputType></PropertyGroup>", true)]
    [InlineData("<PropertyGroup><AssemblyName>X</AssemblyName></PropertyGroup>", false)]
    public void The_nearest_shared_targets_file_is_read_only_for_whether_it_sets_the_output_type(string body, bool expected)
    {
        _tree.Add("Directory.Build.targets", Project(body, string.Empty));

        var facts = Read(Project(string.Empty));

        Assert.Equal(expected, facts.SharedTargetsSetOutputType);
        Assert.Null(facts.Property("OutputType"));
    }

    [Fact]
    public void Whether_it_is_a_test_project_includes_what_shared_files_give_it()
    {
        _tree.Add("Directory.Build.props", Items("<PackageReference Include=\"xunit\"/>"));

        Assert.True(Read(Project(string.Empty)).IsTest);
    }
}
