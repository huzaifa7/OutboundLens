namespace OutboundLens.Analyzer.IntegrationTests;

/// <summary>SC-005: every file that cannot be analysed gives one diagnostic, and costs no other result.</summary>
public sealed class ResilienceTests : IDisposable
{
    private readonly string _root = Directory.CreateTempSubdirectory("outboundlens-").FullName;

    public void Dispose() => Directory.Delete(_root, recursive: true);

    private string Add(string relativePath, string content)
    {
        var path = Path.Combine(_root, relativePath);
        Directory.CreateDirectory(Path.GetDirectoryName(path)!);
        File.WriteAllText(path, content);
        return path;
    }

    private static string Settings(string host) => $$"""{ "Api": { "Url": "https://{{host}}.invalid" } }""";

    [Fact]
    public void Bad_files_are_each_reported_and_every_good_file_is_still_analysed()
    {
        Add("a-good/appsettings.json", Settings("first"));
        Add("b-malformed/appsettings.json", "{ \"Url\": ");
        Add("c-large/appsettings.json", "{}" + new string(' ', 5 * 1024 * 1024));
        Add("d-deep/appsettings.json", new string('[', 100) + new string(']', 100));
        Add("e-dtd/web.config", "<!DOCTYPE c [<!ENTITY e SYSTEM \"file:///etc/passwd\">]><configuration><a>&e;</a></configuration>");
        var locked = Add("f-unreadable/appsettings.json", Settings("hidden"));
        Add("g-good/web.config", """<configuration><appSettings><add key="ApiUrl" value="https://last.invalid" /></appSettings></configuration>""");

        ScanRunner.Scan scan;
        using (MakeUnreadable(locked))
        {
            scan = ScanRunner.Run([_root]);
        }

        Assert.Equal(
            ["https://first.invalid", "https://last.invalid"],
            scan.Findings.Select(f => (string)f["maskedValue"]!));
        Assert.Equal(
            [
                "b-malformed/appsettings.json scan.file_malformed",
                "c-large/appsettings.json scan.file_too_large",
                "d-deep/appsettings.json scan.file_too_deep",
                "e-dtd/web.config scan.xml_dtd_rejected",
                "f-unreadable/appsettings.json scan.file_unreadable",
            ],
            scan.Diagnostics.Select(d => $"{(string?)d["location"]!["filePath"]} {(string?)d["code"]}"));
        Assert.Equal("partial", (string?)scan.Summary["state"]);
        Assert.Equal(7, (int)scan.Summary["configFilesFound"]!);
        Assert.Equal(2, (int)scan.Summary["filesAnalysed"]!);
        Assert.Equal(3, (int)scan.Summary["filesSkipped"]!);
        Assert.Equal(2, (int)scan.Summary["filesFailed"]!);
    }

    [Fact]
    public void Hostile_project_files_are_each_reported_and_do_not_stop_the_scan()
    {
        const int Depth = 100_000;
        Add("a-good/Good.csproj", """<Project Sdk="Microsoft.NET.Sdk.Web" />""");
        Add("a-good/appsettings.json", Settings("first"));
        Add("b-malformed/Malformed.csproj", "<Project><PropertyGroup>");
        Add("c-large/Large.csproj", "<Project/>" + new string(' ', 5 * 1024 * 1024));
        Add(
            "d-deep/Deep.csproj",
            "<Project>" + string.Concat(Enumerable.Repeat("<PropertyGroup>", Depth)) + string.Concat(Enumerable.Repeat("</PropertyGroup>", Depth)) + "</Project>");
        Add("e-dtd/Dtd.csproj", "<!DOCTYPE p [<!ENTITY e SYSTEM \"file:///etc/passwd\">]><Project><PropertyGroup><A>&e;</A></PropertyGroup></Project>");

        var scan = ScanRunner.Run([_root], method: ScanRunner.WorkspaceMethod);

        Assert.Equal("Good", (string?)Assert.Single(scan.Applications)["name"]);
        Assert.Equal(["unreadable", "unreadable", "unreadable", "unreadable"], scan.ReviewProjects.Select(p => (string?)p["reason"]));
        Assert.Equal(4, scan.Diagnostics.Count(d => (string?)d["code"] == "scan.project_unreadable"));
        Assert.Single(scan.Attributions);
        Assert.Equal("partial", (string?)scan.Summary["state"]);
    }

    /// <summary>
    /// Spec FR-001: a scan stopped before grouping has sent its findings and no dependency, so the panel lists
    /// them as not yet organised. It stops within 2 seconds.
    /// </summary>
    [Fact]
    public void A_scan_stopped_before_grouping_has_sent_findings_and_no_dependency()
    {
        Add("App/App.csproj", """<Project Sdk="Microsoft.NET.Sdk.Web" />""");
        for (var i = 0; i < 200; i++)
        {
            Add($"App/appsettings.{i}.json", Settings($"host{i}"));
        }

        // The same folder many times over, so the scan is still finding things when it is stopped.
        using var process = ScanRunner.Start([.. Enumerable.Repeat(_root, 20)], method: ScanRunner.WorkspaceMethod);
        var lines = new List<string>();
        do
        {
            var line = process.StandardOutput.ReadLine();
            Assert.NotNull(line);
            lines.Add(line);
        }
        while (!lines[^1].Contains("\"findings\":[{", StringComparison.Ordinal));

        process.Kill(entireProcessTree: true);

        Assert.True(process.WaitForExit(2_000), "the analyzer was still running");
        Assert.DoesNotContain(lines, line => line.Contains("\"dependencies\":[{", StringComparison.Ordinal));
    }

    /// <summary>An exclusive lock on Windows; no read permission elsewhere (which would not stop root).</summary>
    private static FileStream? MakeUnreadable(string path)
    {
        if (OperatingSystem.IsWindows())
        {
            return new FileStream(path, FileMode.Open, FileAccess.ReadWrite, FileShare.None);
        }

        File.SetUnixFileMode(path, UnixFileMode.None);
        return null;
    }
}
