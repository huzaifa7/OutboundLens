using System.Diagnostics;
using OutboundLens.Analyzer.Configuration.Files;

namespace OutboundLens.Analyzer.UnitTests.Configuration;

/// <summary>Discovery rules sections 1 (files) and 2 (exclusions).</summary>
public sealed class WorkspaceWalkerTests : IDisposable
{
    private readonly TempTree _tree = new();

    public void Dispose() => _tree.Dispose();

    private WalkResult Walk() => WorkspaceWalker.Walk(_tree.Root, cancellationToken: TestContext.Current.CancellationToken);

    private List<string> Found() => [.. Walk().Files.Select(f => f.RelativePath)];

    [Theory]
    [InlineData("appsettings.json", null)]
    [InlineData("AppSettings.JSON", null)]
    [InlineData("appsettings.Production.json", "Production")]
    [InlineData("appsettings.Local.Dev.json", "Local.Dev")]
    public void Settings_files_are_found_with_their_variant(string name, string? variant)
    {
        _tree.Add("src/" + name);

        var file = Assert.Single(Walk().Files);

        Assert.Equal("src/" + name, file.RelativePath);
        Assert.Equal(variant, file.EnvironmentVariant);
    }

    [Fact]
    public void A_project_that_gets_its_test_packages_from_a_shared_file_is_skipped()
    {
        _tree.Add("tests/Directory.Build.props", """<Project><ItemGroup><PackageReference Include="xunit"/></ItemGroup></Project>""");
        _tree.Add("tests/Shop.Checks/Shop.Checks.csproj", "<Project/>");
        _tree.Add("tests/Shop.Checks/appsettings.json");
        _tree.Add("src/Shop/Shop.csproj", "<Project/>");
        _tree.Add("src/Shop/appsettings.json");

        Assert.Equal(["src/Shop/appsettings.json"], Found().Where(f => f.EndsWith(".json", StringComparison.Ordinal)));
    }

    [Theory]
    [InlineData("settings.json")]
    [InlineData("appsettings.json.bak")]
    [InlineData("myappsettings.json")]
    [InlineData("appsettingsX.json")]
    [InlineData("package.json")]
    public void Other_files_are_ignored(string name)
    {
        _tree.Add(name);

        Assert.Empty(Found());
    }

    [Theory]
    [InlineData("web.config", "NamedXml", null)]
    [InlineData("App.Config", "NamedXml", null)]
    [InlineData("web.Release.config", "NamedXml", "Release")]
    [InlineData("app.Debug.Local.config", "NamedXml", "Debug.Local")]
    [InlineData("services.config", "OtherXml", null)]
    [InlineData("webapp.config", "OtherXml", null)]
    [InlineData("settings.XML", "OtherXml", null)]
    public void Xml_files_are_found_by_name_or_left_to_their_content(string name, string format, string? variant)
    {
        _tree.Add(name);

        var file = Assert.Single(Walk().Files);

        Assert.Equal(format, file.Format.ToString());
        Assert.Equal(variant, file.EnvironmentVariant);
    }

    [Theory]
    [InlineData("web.g.config")]
    [InlineData("services.generated.xml")]
    [InlineData("web.config.bak")]
    [InlineData("App.csproj")]
    public void Generated_and_non_xml_names_are_ignored(string name)
    {
        _tree.Add(name);

        Assert.Empty(Found());
    }

    [Theory]
    [InlineData("bin")]
    [InlineData("obj")]
    [InlineData("publish")]
    [InlineData("artifacts")]
    [InlineData("TestResults")]
    [InlineData("node_modules")]
    [InlineData("packages")]
    [InlineData("vendor")]
    [InlineData(".git")]
    [InlineData(".vs")]
    [InlineData(".vscode")]
    [InlineData(".idea")]
    [InlineData("BIN")]
    public void Excluded_directories_are_not_entered(string directory)
    {
        _tree.Add($"src/{directory}/deep/appsettings.json");
        _tree.Add("src/binaries/appsettings.json");

        Assert.Equal(["src/binaries/appsettings.json"], Found());
    }

    [Theory]
    [InlineData("""<Project Sdk="Microsoft.NET.Sdk"><PropertyGroup><IsTestProject>true</IsTestProject></PropertyGroup></Project>""")]
    [InlineData("""<Project Sdk="MSTest.Sdk/3.6.0" />""")]
    [InlineData("""<Project><Sdk Name="MSTest.Sdk" /></Project>""")]
    [InlineData("""<Project><ItemGroup><PackageReference Include="Microsoft.NET.Test.Sdk" /></ItemGroup></Project>""")]
    [InlineData("""<Project><ItemGroup><PackageReference Include="xunit" /></ItemGroup></Project>""")]
    [InlineData("""<Project><ItemGroup><PackageReference Include="xunit.v3" Version="1.0" /></ItemGroup></Project>""")]
    [InlineData("""<Project><ItemGroup><PackageReference Include="nunit" /></ItemGroup></Project>""")]
    [InlineData("""<Project xmlns="http://schemas.microsoft.com/developer/msbuild/2003"><ItemGroup><PackageReference Include="MSTest.TestFramework" /></ItemGroup></Project>""")]
    public void A_test_project_directory_is_excluded_with_everything_under_it(string project)
    {
        _tree.Add("Checks/Checks.csproj", project);
        _tree.Add("Checks/appsettings.json");
        _tree.Add("Checks/data/appsettings.json");

        Assert.Empty(Found());
    }

    [Theory]
    [InlineData("App.Tests/App.Tests.csproj", """<Project Sdk="Microsoft.NET.Sdk" />""")]
    [InlineData("App/App.csproj", """<Project><PropertyGroup><IsTestProject>false</IsTestProject></PropertyGroup></Project>""")]
    [InlineData("App/App.fsproj", """<Project><ItemGroup><PackageReference Include="xunit.runner.utility.extra" /></ItemGroup></Project>""")]
    [InlineData("App/App.csproj", "<Project><not closed")]
    [InlineData("App/App.csproj", """<!DOCTYPE p [<!ENTITY x "true">]><Project><PropertyGroup><IsTestProject>&x;</IsTestProject></PropertyGroup></Project>""")]
    public void Other_projects_are_scanned(string projectPath, string project)
    {
        _tree.Add(projectPath, project);
        _tree.Add(Path.GetDirectoryName(projectPath) + "/appsettings.json");

        Assert.Single(Found());
    }

    [Theory]
    [InlineData("appsettings.g.json")]
    [InlineData("appsettings.Generated.json")]
    public void Generated_files_are_excluded(string name)
    {
        _tree.Add(name);

        Assert.Empty(Found());
    }

    [Fact]
    public void Files_come_in_ordinal_path_order()
    {
        string[] paths = ["appsettings.json", "a/appsettings.json", "a.b/appsettings.json", "appsettings.Production.json", "B/appsettings.json", "a/b/appsettings.json"];
        foreach (var path in paths)
        {
            _tree.Add(path);
        }

        Assert.Equal(paths.Order(StringComparer.Ordinal), Found());
    }

    [Fact]
    public void Directory_links_are_never_followed()
    {
        using var outside = new TempTree();
        outside.Add("appsettings.json");
        _tree.Add("real/appsettings.json");
        LinkDirectory(Path.Combine(_tree.Root, "escape"), outside.Root);
        LinkDirectory(Path.Combine(_tree.Root, "loop"), _tree.Root);

        Assert.Equal(["real/appsettings.json"], Found());
    }

    [Fact]
    public void A_file_link_is_read_only_if_its_target_is_inside_the_folder()
    {
        using var outside = new TempTree();
        var external = outside.Add("secrets.json");
        var inside = _tree.Add("shared/settings.json");
        try
        {
            File.CreateSymbolicLink(Path.Combine(_tree.Root, "appsettings.Outside.json"), external);
            File.CreateSymbolicLink(Path.Combine(_tree.Root, "appsettings.Inside.json"), inside);
        }
        catch (Exception ex) when (OperatingSystem.IsWindows() && ex is IOException or UnauthorizedAccessException)
        {
            // Windows needs Developer Mode or elevation to create file links; the CI runners for other
            // systems cover this case.
            return;
        }

        Assert.Equal(["appsettings.Inside.json"], Found());
    }

    [Fact]
    public void Directories_visited_are_counted()
    {
        _tree.Add("a/b/appsettings.json");

        Assert.Equal(3, Walk().DirectoriesVisited);
    }

    /// <summary>A symbolic link, or on Windows a junction, which needs no special rights.</summary>
    private static void LinkDirectory(string link, string target)
    {
        if (!OperatingSystem.IsWindows())
        {
            Directory.CreateSymbolicLink(link, target);
            return;
        }

        var start = new ProcessStartInfo("cmd.exe") { UseShellExecute = false, RedirectStandardOutput = true };
        foreach (var argument in new[] { "/c", "mklink", "/J", link, target })
        {
            start.ArgumentList.Add(argument);
        }

        using var process = Process.Start(start)!;
        process.WaitForExit();
        Assert.Equal(0, process.ExitCode);
    }
}
