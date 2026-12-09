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
