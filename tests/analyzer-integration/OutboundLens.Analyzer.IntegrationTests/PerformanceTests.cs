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
