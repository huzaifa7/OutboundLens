using OutboundLens.Analyzer.Attribution.Classification;
using OutboundLens.Analyzer.Attribution.Projects;
using OutboundLens.Analyzer.UnitTests.Configuration;

namespace OutboundLens.Analyzer.UnitTests.Attribution;

/// <summary>Attribution rules section 2: the ordered table, one matching and one non-matching case per row.</summary>
public sealed class ClassificationTests : IDisposable
{
    private const string Plain = "Microsoft.NET.Sdk";
    private const string Web = "Microsoft.NET.Sdk.Web";
    private const string Worker = "Microsoft.NET.Sdk.Worker";
    private const string WebGuid = "{349c5851-65df-11da-9384-00065b232349b}";

    private readonly TempTree _tree = new();
    private int _count;

    public void Dispose() => _tree.Dispose();

    private static string Project(string? sdk, string properties = "", string items = "", string other = "") =>
        $"<Project{(sdk is null ? string.Empty : $" Sdk=\"{sdk}\"")}><PropertyGroup>{properties}</PropertyGroup><ItemGroup>{items}</ItemGroup>{other}</Project>";

    private static string Package(string name) => $"<PackageReference Include=\"{name}\"/>";

    private static string Output(string type) => $"<OutputType>{type}</OutputType>";

    private static string Conditional(string name, string value) => $"<{name} Condition=\"'a'=='b'\">{value}</{name}>";

    private ProjectClassification Classify(string content, string? name = null)
    {
        var path = name ?? $"p{_count++}/A.csproj";
        _tree.Add(path, content);
        return Classifier.Classify(ProjectFactsReader.Read(_tree.Root, path));
    }

    private void Matches(string rule, ProjectCategory category, string content)
    {
        var result = Classify(content);

        Assert.Equal((rule, category), (result.Rule, result.Category));
    }

    private void DoesNotMatch(string rule, string content) => Assert.NotEqual(rule, Classify(content).Rule);

    [Fact]
    public void Row_1_unreadable()
    {
        Matches("review.unreadable", ProjectCategory.NeedsReview, "<Project>");
        Matches("review.unreadable", ProjectCategory.NeedsReview, "<!DOCTYPE Project><Project/>");
        DoesNotMatch("review.unreadable", "<Project/>");
    }

    [Fact]
    public void Row_2_test()
    {
        Matches("test", ProjectCategory.Test, Project(Web, "<IsTestProject>true</IsTestProject>"));
        Matches("test", ProjectCategory.Test, Project(Plain, Output("Exe"), Package("Microsoft.NET.Test.Sdk")));
        Matches("test", ProjectCategory.Test, Project(null, "<ProjectTypeGuids>{3AC096D0-A1C2-E12C-1390-A8335801FDAB}</ProjectTypeGuids>"));
        DoesNotMatch("test", Project(Plain, "<IsTestProject>false</IsTestProject>"));
    }

    [Fact]
    public void Row_3_compiler_component()
    {
        Matches("tool.compiler", ProjectCategory.Tooling, Project(Plain, "<IsRoslynComponent>true</IsRoslynComponent>"));
        DoesNotMatch("tool.compiler", Project(Plain, "<IsRoslynComponent>false</IsRoslynComponent>"));
    }

    [Fact]
    public void Row_4_packaged_tool()
    {
        Matches("tool.packaged", ProjectCategory.Tooling, Project(Plain, Output("Exe") + "<PackAsTool>True</PackAsTool>"));
        DoesNotMatch("tool.packaged", Project(Plain, Output("Exe") + "<PackAsTool>false</PackAsTool>"));
    }

    [Fact]
    public void Row_5_orchestration_host()
    {
        Matches("tool.orchestration", ProjectCategory.Tooling, Project(Plain, Output("Exe") + "<IsAspireHost>true</IsAspireHost>"));
        Matches("tool.orchestration", ProjectCategory.Tooling, Project(Plain, Output("Exe"), Package("Aspire.Hosting.AppHost")));
        Matches("tool.orchestration", ProjectCategory.Tooling, Project(Plain + ";Aspire.AppHost.Sdk/9.0.0", Output("Exe")));
        DoesNotMatch("tool.orchestration", Project(Plain, Output("Exe"), Package("Aspire.Hosting")));
    }

    [Theory]
    [InlineData("BenchmarkDotNet")]
    [InlineData("Nuke.Common")]
    [InlineData("Cake.Frosting")]
    [InlineData("Bullseye")]
    [InlineData("benchmarkdotnet")]
    public void Row_6_benchmarking_or_build_automation_package(string package)
    {
        Matches("tool.automation", ProjectCategory.Tooling, Project(Plain, Output("Exe"), Package(package)));
    }

    [Fact]
    public void Row_6_matches_exact_package_names_only()
    {
        DoesNotMatch("tool.automation", Project(Plain, Output("Exe"), Package("BenchmarkDotNet.Annotations")));
    }

    [Theory]
    [InlineData("IsRoslynComponent")]
    [InlineData("PackAsTool")]
    [InlineData("IsAspireHost")]
    public void Row_6a_a_conditional_tool_setting(string setting)
    {
        var result = Classify(Project(Plain, Output("Exe") + Conditional(setting, "true")));

        Assert.Equal(("review.tool_setting", "conditional_tool_setting"), (result.Rule, result.ReviewReason));
    }

    [Fact]
    public void Row_6a_does_not_apply_when_something_else_makes_it_a_tool()
    {
        Matches("tool.packaged", ProjectCategory.Tooling, Project(Plain, "<PackAsTool>true</PackAsTool>" + Conditional("IsRoslynComponent", "true")));
    }

    [Fact]
    public void Row_7_conditional_output_type()
    {
        var result = Classify(Project(Web, Conditional("OutputType", "Exe")));

        Assert.Equal(("review.output_type", "conditional_output_type"), (result.Rule, result.ReviewReason));
        DoesNotMatch("review.output_type", Project(Plain, Output("Exe")));
    }

    [Fact]
    public void Row_7a_conditional_functions_version()
    {
        var result = Classify(Project(Plain, Output("Exe") + Conditional("AzureFunctionsVersion", "v4")));

        Assert.Equal(("review.functions_setting", "conditional_functions_setting"), (result.Rule, result.ReviewReason));
        Matches(
            "app.functions",
            ProjectCategory.Application,
            Project(Plain, Output("Exe") + Conditional("AzureFunctionsVersion", "v4"), Package("Microsoft.Azure.Functions.Worker.Sdk")));
    }

    [Theory]
    [InlineData("<AzureFunctionsVersion>v4</AzureFunctionsVersion>", "")]
    [InlineData("", "<PackageReference Include=\"Microsoft.NET.Sdk.Functions\"/>")]
    [InlineData("", "<PackageReference Include=\"Microsoft.Azure.Functions.Worker.Sdk\"/>")]
    [InlineData("<OutputType>Exe</OutputType>", "<PackageReference Include=\"Microsoft.Azure.Functions.Worker\"/>")]
    public void Row_8_azure_functions(string properties, string items)
    {
        var result = Classify(Project(Plain, properties, items));

        Assert.Equal(("app.functions", "azure-functions"), (result.Rule, result.Kind));
    }

    [Fact]
    public void Row_8_the_worker_package_alone_is_a_library_not_a_functions_app()
    {
        Matches("library.default", ProjectCategory.Library, Project(Plain, items: Package("Microsoft.Azure.Functions.Worker")));
    }

    [Theory]
    [InlineData(Web)]
    [InlineData(Worker)]
    [InlineData("Microsoft.NET.Sdk.BlazorWebAssembly")]
    public void Row_9_a_web_or_worker_sdk_declared_as_a_library(string sdk)
    {
        var result = Classify(Project(sdk, Output("Library")));

        Assert.Equal(("review.sdk_conflict", "sdk_conflicts_with_output"), (result.Rule, result.ReviewReason));
        DoesNotMatch("review.sdk_conflict", Project(sdk, Output("Exe")));
    }

    [Theory]
    [InlineData(Web)]
    [InlineData("Microsoft.NET.Sdk.BlazorWebAssembly")]
    public void Row_10_web(string sdk)
    {
        var result = Classify(Project(sdk));

        Assert.Equal(("app.web_sdk", "web"), (result.Rule, result.Kind));
        DoesNotMatch("app.web_sdk", Project("Microsoft.NET.Sdk.Razor"));
    }

    [Fact]
    public void Row_11_worker()
    {
        var result = Classify(Project(Worker));

        Assert.Equal(("app.worker_sdk", "worker"), (result.Rule, result.Kind));
        DoesNotMatch("app.worker_sdk", Project(Plain));
    }

    [Fact]
    public void Row_12_legacy_web_project()
    {
        var result = Classify(Project(null, Output("Library") + $"<ProjectTypeGuids>{WebGuid.ToUpperInvariant()}</ProjectTypeGuids>"));

        Assert.Equal(("review.legacy_web", "legacy_web_project"), (result.Rule, result.ReviewReason));
        DoesNotMatch("review.legacy_web", Project(null, Output("Library")));
    }

    [Fact]
    public void Row_13_windowed_executable()
    {
        var result = Classify(Project(Plain, Output("WinExe")));

        Assert.Equal(("app.windowed", "desktop"), (result.Rule, result.Kind));
        DoesNotMatch("app.windowed", Project(Plain, Output("Exe")));
    }

    [Theory]
    [InlineData("UseWPF")]
    [InlineData("UseWindowsForms")]
    [InlineData("UseMaui")]
    public void Row_14_executable_with_a_desktop_framework(string setting)
    {
        var result = Classify(Project(Plain, Output("Exe") + $"<{setting}>true</{setting}>"));

        Assert.Equal(("app.desktop_ui", "desktop"), (result.Rule, result.Kind));
        Matches("app.exe", ProjectCategory.Application, Project(Plain, Output("Exe") + Conditional(setting, "true")));
    }

    [Theory]
    [InlineData(Plain)]
    [InlineData(null)]
    public void Row_15_console(string? sdk)
    {
        var result = Classify(Project(sdk, Output("Exe")));

        Assert.Equal(("app.exe", "console"), (result.Rule, result.Kind));
        DoesNotMatch("app.exe", Project(sdk, Output("Library")));
    }

    [Fact]
    public void Row_16_declared_library()
    {
        Matches("library.declared", ProjectCategory.Library, Project(Plain, Output("Library")));
        DoesNotMatch("library.declared", Project(Plain));
    }

    [Fact]
    public void Row_16a_an_output_type_that_may_come_from_a_file_that_is_not_read()
    {
        var imported = Classify(Project(Plain, other: "<Import Project=\"../common.props\"/>"));
        _tree.Add("targets/Directory.Build.targets", Project(null, Output("Exe")));
        var targets = Classify(Project(Plain), "targets/B/B.csproj");

        Assert.Equal(("review.output_not_read", "output_type_not_read"), (imported.Rule, imported.ReviewReason));
        Assert.Equal("review.output_not_read", targets.Rule);
        Matches("library.declared", ProjectCategory.Library, Project(Plain, Output("Library"), other: "<Import Project=\"x.props\"/>"));
    }

    [Theory]
    [InlineData(Plain)]
    [InlineData("Microsoft.NET.Sdk.Razor")]
    [InlineData(null)]
    public void Row_17_default_library(string? sdk)
    {
        Matches("library.default", ProjectCategory.Library, Project(sdk));
    }

    [Theory]
    [InlineData("Microsoft.Build.NoTargets", "")]
    [InlineData(Plain, "<OutputType>Module</OutputType>")]
    public void Row_18_anything_else(string sdk, string properties)
    {
        var result = Classify(Project(sdk, properties));

        Assert.Equal(("review.unknown", "unknown_project_type"), (result.Rule, result.ReviewReason));
    }

    [Fact]
    public void The_first_matching_row_wins()
    {
        Matches("test", ProjectCategory.Test, Project(Web, "<IsTestProject>true</IsTestProject><PackAsTool>true</PackAsTool>"));
        Matches("tool.compiler", ProjectCategory.Tooling, Project(Plain, "<IsRoslynComponent>true</IsRoslynComponent><PackAsTool>true</PackAsTool>"));
        Matches("tool.packaged", ProjectCategory.Tooling, Project(Plain, Conditional("OutputType", "Exe") + "<PackAsTool>true</PackAsTool>"));
        Matches("app.functions", ProjectCategory.Application, Project(Web, "<AzureFunctionsVersion>v4</AzureFunctionsVersion>"));
    }

    [Theory]
    [InlineData("tests/Shop.Tests/Shop.Tests.csproj")]
    [InlineData("tools/Shop.Benchmarks/Shop.Benchmarks.csproj")]
    [InlineData("samples/Shop.Sample/Shop.Sample.csproj")]
    public void Names_and_folders_never_decide(string path)
    {
        Assert.Equal("app.exe", Classify(Project(Plain, Output("Exe")), path).Rule);
    }
}
