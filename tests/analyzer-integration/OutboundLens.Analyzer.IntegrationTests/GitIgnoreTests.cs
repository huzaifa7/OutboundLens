using System.Diagnostics;

namespace OutboundLens.Analyzer.IntegrationTests;

/// <summary>FR-005a (ignored files are scanned and marked) and FR-013a (a repository cannot make Git run anything).</summary>
public sealed class GitIgnoreTests : IDisposable
{
    private const string Settings = """{ "Api": { "Url": "https://api.invalid" } }""";

    private readonly string _root = Directory.CreateTempSubdirectory("outboundlens-").FullName;

    public void Dispose()
    {
        // Git marks its object files read-only, which stops Windows deleting them.
        foreach (var file in Directory.EnumerateFiles(_root, "*", SearchOption.AllDirectories))
        {
            File.SetAttributes(file, FileAttributes.Normal);
        }

        Directory.Delete(_root, recursive: true);
    }

    private void Add(string relativePath, string content = Settings)
    {
        var path = Path.Combine(_root, relativePath);
        Directory.CreateDirectory(Path.GetDirectoryName(path)!);
        File.WriteAllText(path, content);
    }

    private void Git(params string[] arguments)
    {
        var start = new ProcessStartInfo("git") { RedirectStandardOutput = true, RedirectStandardError = true };
        foreach (var argument in (string[])["-C", _root, .. arguments])
        {
            start.ArgumentList.Add(argument);
        }

        using var process = Process.Start(start)!;
        var output = process.StandardOutput.ReadToEndAsync(TestContext.Current.CancellationToken);
        var error = process.StandardError.ReadToEnd();
        _ = output.GetAwaiter().GetResult();
        process.WaitForExit();
        Assert.True(process.ExitCode == 0, error);
    }

    private static Dictionary<string, bool> Marks(ScanRunner.Scan scan) =>
        scan.Findings.ToDictionary(f => (string)f["location"]!["filePath"]!, f => (bool)f["isGitIgnored"]!);

    [Fact]
    public void An_ignored_file_is_scanned_and_marked_and_others_are_not()
    {
        Git("init", "--quiet");
        Add(".gitignore", "appsettings.Local.json\nappsettings.Tracked.json\nprivate/\n");
        Add("appsettings.json");
        Add("appsettings.Local.json");
        Add("appsettings.Tracked.json");
        Add("private/ünïcode name/appsettings.json");
        Git("add", "--force", "appsettings.Tracked.json");

        var marks = Marks(ScanRunner.Run([_root]));

        Assert.Equal(
            new Dictionary<string, bool>
            {
                ["appsettings.json"] = false,
                ["appsettings.Local.json"] = true,
                // Tracked, so Git does not ignore it whatever the ignore file says.
                ["appsettings.Tracked.json"] = false,
                ["private/ünïcode name/appsettings.json"] = true,
            },
            marks);
    }

    [Fact]
    public void Outside_a_repository_nothing_is_marked()
    {
        Add(".gitignore", "appsettings.json\n");
        Add("appsettings.json");

        var scan = ScanRunner.Run([_root]);

        Assert.False(Assert.Single(Marks(scan)).Value);
        Assert.Equal("complete", (string?)scan.Summary["state"]);
        Assert.Empty(scan.Diagnostics);
    }

    [Fact]
    public void Without_Git_nothing_is_marked_and_the_scan_succeeds()
    {
        Git("init", "--quiet");
        Add(".gitignore", "appsettings.json\n");
        Add("appsettings.json");

        var scan = ScanRunner.Run([_root], new Dictionary<string, string> { ["PATH"] = string.Empty });

        Assert.False(Assert.Single(Marks(scan)).Value);
        Assert.Equal("complete", (string?)scan.Summary["state"]);
    }

    [Fact]
    public void Programs_named_in_the_repository_settings_are_never_run()
    {
        Git("init", "--quiet");
        Add(".gitignore", "appsettings.Local.json\n");
        Add("appsettings.Local.json");
        var marker = Path.Combine(_root, "ran").Replace('\\', '/');
        Add("hooks/post-index-change", $"#!/bin/sh\necho hook >> '{marker}'\n");
        if (!OperatingSystem.IsWindows())
        {
            File.SetUnixFileMode(Path.Combine(_root, "hooks/post-index-change"), UnixFileMode.UserRead | UnixFileMode.UserExecute);
        }

        Git("config", "core.hooksPath", Path.Combine(_root, "hooks").Replace('\\', '/'));
        Git("config", "core.fsmonitor", $"echo monitor >> '{marker}';false");

        // Proof that the trap works: an ordinary Git command runs it.
        Git("status", "--porcelain");
        Assert.True(File.Exists(marker), "the repository settings did not run anything even without protection");
        File.Delete(marker);

        var marks = Marks(ScanRunner.Run([_root]));

        Assert.True(marks["appsettings.Local.json"]);
        Assert.False(File.Exists(marker), "the scan ran a program named by the repository");
    }
}
