using System.Diagnostics;

namespace OutboundLens.Analyzer.IntegrationTests;

/// <summary>SC-006 (speed) and SC-007 (a cancelled scan stops quickly).</summary>
public sealed class PerformanceTests : IDisposable
{
    private const int Files = 10_000;
    private const int ConfigurationFiles = 200;

    private readonly string _root = Directory.CreateTempSubdirectory("outboundlens-").FullName;

    public PerformanceTests()
    {
        for (var i = 0; i < Files; i++)
        {
            var directory = Path.Combine(_root, $"project{i / 100}");
            if (i % 100 == 0)
            {
                Directory.CreateDirectory(directory);
            }

            var isConfiguration = i % (Files / ConfigurationFiles) == 0;
            File.WriteAllText(
                Path.Combine(directory, isConfiguration ? $"appsettings.{i}.json" : $"File{i}.cs"),
                isConfiguration ? $$"""{ "Api": { "Url": "https://host{{i}}.invalid" } }""" : "// source");
        }
    }

    public void Dispose() => Directory.Delete(_root, recursive: true);

    [Fact]
    public void Ten_thousand_files_are_scanned_in_under_30_seconds()
    {
        var timer = Stopwatch.StartNew();

        var scan = ScanRunner.Run([_root]);

        Assert.True(timer.Elapsed < TimeSpan.FromSeconds(30), $"took {timer.Elapsed}");
        Assert.Equal(ConfigurationFiles, scan.Findings.Count);
        Assert.Equal("complete", (string?)scan.Summary["state"]);
    }

    [Fact]
    public void Killing_a_running_scan_ends_it_within_2_seconds()
    {
        // The same folder many times over, so the scan is certainly still running when it is killed.
        using var process = ScanRunner.Start([.. Enumerable.Repeat(_root, 50)]);
        Assert.NotNull(process.StandardOutput.ReadLine());
        Assert.False(process.HasExited);

        var timer = Stopwatch.StartNew();
        process.Kill(entireProcessTree: true);

        Assert.True(process.WaitForExit(2_000), "the analyzer was still running");
        Assert.True(timer.Elapsed < TimeSpan.FromSeconds(2), $"took {timer.Elapsed}");
    }
}

/// <summary>Feature 2 SC-006 (speed over source code) and SC-007 (a cancelled scan stops quickly).</summary>
public sealed class SourcePerformanceTests : IDisposable
{
    private const int Files = 2_000;

    private readonly string _root = Directory.CreateTempSubdirectory("outboundlens-").FullName;

    public SourcePerformanceTests()
    {
        File.WriteAllText(
            Path.Combine(_root, "App.csproj"),
            """<Project Sdk="Microsoft.NET.Sdk.Web"><PropertyGroup><ImplicitUsings>enable</ImplicitUsings></PropertyGroup></Project>""");
        for (var i = 0; i < Files; i++)
        {
            var directory = Path.Combine(_root, $"folder{i / 100}");
            if (i % 100 == 0)
            {
                Directory.CreateDirectory(directory);
            }

            // Every file makes the analyzer resolve a type, follow a constant and mask an address.
            File.WriteAllText(
                Path.Combine(directory, $"Client{i}.cs"),
                $$"""
                namespace App;

                public sealed class Client{{i}}
                {
                    private const string Address = "https://host{{i}}.invalid/api";
                    private readonly HttpClient _client = new();

                    public async Task<string> GetAsync(IConfiguration configuration, int id)
                    {
                        _client.BaseAddress = new Uri(configuration["Client{{i}}:Url"]!);
                        await _client.GetAsync(Address);
                        var total = 0;
                        for (var n = 0; n < id; n++)
                        {
                            total += n * 2;
                        }

                        return await _client.GetStringAsync($"https://host{{i}}.invalid/items/{total}");
                    }
                }
                """);
        }
    }

    public void Dispose() => Directory.Delete(_root, recursive: true);

    [Fact]
    public void Two_thousand_source_files_are_scanned_in_under_60_seconds()
    {
        var timer = Stopwatch.StartNew();

        var scan = ScanRunner.Run([_root], timeoutMs: 120_000, method: ScanRunner.WorkspaceMethod);

        Assert.True(timer.Elapsed < TimeSpan.FromSeconds(60), $"took {timer.Elapsed}");
        TestContext.Current.TestOutputHelper?.WriteLine($"[SC-006] {Files} files in {timer.Elapsed}");
        Assert.Equal(Files * 3, scan.SourceFindings.Count);
        Assert.Equal("complete", (string?)scan.Summary["state"]);
    }

    [Fact]
    public void Killing_a_running_source_scan_ends_it_within_2_seconds()
    {
        using var process = ScanRunner.Start([.. Enumerable.Repeat(_root, 5)], method: ScanRunner.WorkspaceMethod);
        Assert.NotNull(process.StandardOutput.ReadLine());
        Assert.False(process.HasExited);

        var timer = Stopwatch.StartNew();
        process.Kill(entireProcessTree: true);

        Assert.True(process.WaitForExit(2_000), "the analyzer was still running");
        Assert.True(timer.Elapsed < TimeSpan.FromSeconds(2), $"took {timer.Elapsed}");
    }
}

/// <summary>
/// Feature 3 SC-007 and Feature 4 SC-007: attributing and grouping a large workspace, and cancelling it. Every
/// file has a destination of its own, one that all of them share, and a read of a setting of its application.
/// </summary>
public sealed class AttributionPerformanceTests : IDisposable
{
    private const int Projects = 100;
    private const int FilesPerProject = 19;
    private const int SharedFiles = 100;

    private readonly string _root = Directory.CreateTempSubdirectory("outboundlens-").FullName;

    public AttributionPerformanceTests()
    {
        var shared = Directory.CreateDirectory(Path.Combine(_root, "Shared")).FullName;
        for (var i = 0; i < SharedFiles; i++)
        {
            File.WriteAllText(Path.Combine(shared, $"Shared{i}.cs"), Client($"Shared{i}", $"https://shared{i}.invalid/"));
        }

        for (var p = 0; p < Projects; p++)
        {
            var directory = Directory.CreateDirectory(Path.Combine(_root, $"App{p}")).FullName;
            File.WriteAllText(Path.Combine(directory, "appsettings.json"), """{ "Api": { "Url": "https://common.invalid/" } }""");
            File.WriteAllText(
                Path.Combine(directory, $"App{p}.csproj"),
                """<Project Sdk="Microsoft.NET.Sdk.Web"><ItemGroup><Compile Include="../Shared/**/*.cs" /></ItemGroup></Project>""");
            for (var f = 0; f < FilesPerProject; f++)
            {
                File.WriteAllText(Path.Combine(directory, $"Client{f}.cs"), Client($"Client{f}", $"https://app{p}-{f}.invalid/"));
            }
        }
    }

    public void Dispose() => Directory.Delete(_root, recursive: true);

    private static string Client(string name, string url) => $$"""
        using System;
        using System.Net.Http;
        using Microsoft.Extensions.Configuration;

        public sealed class {{name}}
        {
            private readonly HttpClient _client = new();

            public void Call() => _client.GetAsync("{{url}}");

            public void Common() => _client.GetAsync("https://common.invalid/");

            public void Configured(IConfiguration configuration) => _client.BaseAddress = new Uri(configuration["Api:Url"]);
        }
        """;

    [Fact]
    public void A_hundred_projects_and_two_thousand_files_are_attributed_in_under_60_seconds()
    {
        var timer = Stopwatch.StartNew();

        var scan = ScanRunner.Run([_root], timeoutMs: 120_000, method: ScanRunner.WorkspaceMethod);

        Assert.True(timer.Elapsed < TimeSpan.FromSeconds(60), $"took {timer.Elapsed}");
        TestContext.Current.TestOutputHelper?.WriteLine($"[SC-007] {Projects} projects in {timer.Elapsed}");
        Assert.Equal(Projects, scan.Applications.Count);
        // Each application has its setting, and three references in each of its own and the shared files.
        static int Links(IEnumerable<System.Text.Json.Nodes.JsonObject> records) => records.Sum(a => a["findingIds"]!.AsArray().Count);
        Assert.Equal(Projects * (((FilesPerProject + SharedFiles) * 3) + 1), Links(scan.Attributions));
        Assert.Equal(Projects * (FilesPerProject + SharedFiles), Links(scan.Attributions.Where(a => a["matchedBySettingName"] is not null)));
        // One for each file's own destination, and one that everything else shares.
        Assert.Equal((Projects * FilesPerProject) + SharedFiles + 1, scan.Dependencies.Count);
        Assert.Equal("complete", (string?)scan.Summary["state"]);
    }

    [Fact]
    public void Killing_a_scan_during_attribution_ends_it_within_2_seconds()
    {
        using var process = ScanRunner.Start([_root], method: ScanRunner.WorkspaceMethod);
        string? line;
        do
        {
            line = process.StandardOutput.ReadLine();
        }
        while (line is not null && !line.Contains("\"applications\":[", StringComparison.Ordinal));

        Assert.NotNull(line);
        var timer = Stopwatch.StartNew();
        process.Kill(entireProcessTree: true);

        Assert.True(process.WaitForExit(2_000), "the analyzer was still running");
        Assert.True(timer.Elapsed < TimeSpan.FromSeconds(2), $"took {timer.Elapsed}");
    }
}
