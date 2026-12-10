using System.Text;
using OutboundLens.Analyzer.Configuration;
using OutboundLens.Analyzer.Core.Protocol;
using OutboundLens.Analyzer.Core.Scanning;

namespace OutboundLens.Analyzer.UnitTests.Configuration;

/// <summary>Every diagnostic and every limit (data-model.md Diagnostic; discovery rules section 7).</summary>
public sealed class DiagnosticTests : IDisposable
{
    private const int MaxFileBytes = 5 * 1024 * 1024;

    private readonly TempTree _tree = new();

    public void Dispose() => _tree.Dispose();

    private sealed class Sink : IScanSink
    {
        public List<ScanProgress> Progress { get; } = [];

        public List<ConfigurationFinding> Findings { get; } = [];

        public List<Diagnostic> Diagnostics { get; } = [];

        public void Report(ScanProgress progress) => Progress.Add(progress);

        public void Add(ConfigurationFinding finding) => Findings.Add(finding);

        public void Add(SourceFinding finding) => throw new NotSupportedException();

        public void Add(Diagnostic diagnostic) => Diagnostics.Add(diagnostic);
    }

    /// <summary>A clock that moves on every time it is read.</summary>
    private sealed class SteppingClock(TimeSpan step) : TimeProvider
    {
        private long _ticks;

        public override long TimestampFrequency => TimeSpan.TicksPerSecond;

        public override long GetTimestamp() => _ticks += step.Ticks;
    }

    private (ScanSummary Summary, Sink Sink) Scan(ConfigurationScanner? scanner = null, params string[] folders)
    {
        var sink = new Sink();
        var summary = (scanner ?? new ConfigurationScanner()).Scan(
            folders.Length == 0 ? [_tree.Root] : folders,
            sink,
            TestContext.Current.CancellationToken);
        return (summary, sink);
    }

    private static string Settings(int urls) =>
        "{" + string.Join(',', Enumerable.Range(0, urls).Select(i => $"\"Url{i}\":\"https://host{i}.invalid\"")) + "}";

    [Theory]
    [InlineData("scan.attribution_limit_reached", "The scan reached the limit of 100,000 links between applications and results, so the rest are listed as unattributed.")]
    [InlineData("scan.project_unreadable", "A project file could not be read, so the project could not be classified.")]
    [InlineData("scan.project_reference_missing", "A project refers to a project file that is not in the workspace, so the reference was ignored.")]
    public void A_diagnostic_about_a_project_is_a_warning_with_fixed_text(string code, string message)
    {
        var diagnostic = ScanDiagnostics.Create(code, 0, "src/App/App.csproj");

        Assert.Equal(("warning", "analyzer", message), (diagnostic.Severity, diagnostic.Source, diagnostic.Message));
        Assert.Equal("src/App/App.csproj", diagnostic.Location?.FilePath);
    }

    [Theory]
    [InlineData("appsettings.json", "{ \"Url\": ", "scan.file_malformed", false)]
    [InlineData("web.config", "<configuration><appSettings>", "scan.file_malformed", false)]
    [InlineData("web.config", "<!DOCTYPE configuration><configuration/>", "scan.xml_dtd_rejected", true)]
    public void A_bad_file_gives_one_diagnostic_and_the_scan_goes_on(string name, string content, string code, bool skipped)
    {
        _tree.Add("bad/" + name, content);
        _tree.Add("good/appsettings.json", Settings(1));

        var (summary, sink) = Scan();

        var diagnostic = Assert.Single(sink.Diagnostics);
        Assert.Equal(code, diagnostic.Code);
        Assert.Equal("warning", diagnostic.Severity);
        Assert.Equal("analyzer", diagnostic.Source);
        Assert.Equal(0, diagnostic.WorkspaceFolder);
        Assert.Equal("bad/" + name, diagnostic.Location!.FilePath);
        Assert.Single(sink.Findings);
        Assert.Equal("partial", summary.State);
        Assert.Equal((2, 1, skipped ? 1 : 0, skipped ? 0 : 1), (summary.ConfigFilesFound, summary.FilesAnalysed, summary.FilesSkipped, summary.FilesFailed));
    }

    [Fact]
    public void An_unsupported_encoding_is_unreadable()
    {
        File.WriteAllBytes(_tree.Add("appsettings.json"), [0x7B, 0x22, 0xFF, 0xFE, 0x22, 0x7D]);

        var (summary, sink) = Scan();

        Assert.Equal("scan.file_unreadable", Assert.Single(sink.Diagnostics).Code);
        Assert.Equal("partial", summary.State);
        Assert.Equal(1, summary.FilesFailed);
    }

    [Theory]
    [InlineData(MaxFileBytes, null)]
    [InlineData(MaxFileBytes + 1, "scan.file_too_large")]
    public void Files_over_5_MB_are_skipped(int size, string? code)
    {
        _tree.Add("appsettings.json", "{}" + new string(' ', size - 2));

        var (summary, sink) = Scan();

        Assert.Equal(code, sink.Diagnostics.SingleOrDefault()?.Code);
        Assert.Equal(code is null ? 0 : 1, summary.FilesSkipped);
        Assert.Equal(code is null ? "complete" : "partial", summary.State);
    }

    [Fact]
    public void A_large_XML_file_that_nothing_says_is_configuration_is_ignored()
    {
        _tree.Add("data.xml", "<data>" + new string(' ', MaxFileBytes) + "</data>");

        var (summary, sink) = Scan();

        Assert.Empty(sink.Diagnostics);
        Assert.Equal(0, summary.ConfigFilesFound);
        Assert.Equal("complete", summary.State);
    }

    [Fact]
    public void A_file_nested_more_than_64_levels_is_skipped()
    {
        _tree.Add("appsettings.json", new string('[', 65) + new string(']', 65));

        var (summary, sink) = Scan();

        Assert.Equal("scan.file_too_deep", Assert.Single(sink.Diagnostics).Code);
        Assert.Equal(1, summary.FilesSkipped);
    }

    [Fact]
    public void A_missing_workspace_folder_is_reported_without_a_path()
    {
        var (summary, sink) = Scan(null, Path.Combine(_tree.Root, "gone"));

        var diagnostic = Assert.Single(sink.Diagnostics);
        Assert.Equal("scan.folder_unreadable", diagnostic.Code);
        Assert.Equal(0, diagnostic.WorkspaceFolder);
        Assert.Null(diagnostic.Location);
        Assert.Equal("partial", summary.State);
    }

    [Theory]
    [InlineData(10_000, false)]
    [InlineData(10_001, true)]
    public void The_scan_stops_at_10000_findings(int urls, bool limited)
    {
        _tree.Add("a/appsettings.json", Settings(urls));
        _tree.Add("b/appsettings.json", "{ \"Url\": ");

        var (summary, sink) = Scan();

        Assert.Equal(10_000, sink.Findings.Count);
        var codes = sink.Diagnostics.Select(d => d.Code);
        Assert.Equal(limited ? ["scan.result_limit_reached"] : ["scan.file_malformed"], codes);
        Assert.Equal("partial", summary.State);
    }

    [Fact]
    public void The_limit_applies_across_workspace_folders()
    {
        _tree.Add("a/appsettings.json", Settings(6_000));
        _tree.Add("b/appsettings.json", Settings(6_000));
        _tree.Add("c/appsettings.json", Settings(1));

        var (_, sink) = Scan(null, Path.Combine(_tree.Root, "a"), Path.Combine(_tree.Root, "b"), Path.Combine(_tree.Root, "c"));

        Assert.Equal(10_000, sink.Findings.Count);
        Assert.Equal("scan.result_limit_reached", Assert.Single(sink.Diagnostics).Code);
    }

    [Fact]
    public void Messages_never_quote_the_file()
    {
        _tree.Add("a/appsettings.json", "{ \"Password\": hunter2 }");
        _tree.Add("b/web.config", "<configuration><hunter2></configuration>");
        _tree.Add("c/web.config", "<!DOCTYPE hunter2><configuration/>");

        var (_, sink) = Scan();

        Assert.Equal(3, sink.Diagnostics.Count);
        Assert.All(sink.Diagnostics, d => Assert.DoesNotContain("hunter2", d.Message, StringComparison.Ordinal));
    }

    [Fact]
    public void Progress_is_reported_while_files_are_processed()
    {
        for (var i = 0; i < 20; i++)
        {
            _tree.Add($"p{i:00}/appsettings.json", Settings(1));
        }

        var (_, sink) = Scan(new ConfigurationScanner(new SteppingClock(TimeSpan.FromMilliseconds(300))));

        Assert.True(sink.Progress.Count >= 20, $"{sink.Progress.Count} reports");
        Assert.Equal(sink.Progress.Select(p => p.FilesAnalysed).Order(), sink.Progress.Select(p => p.FilesAnalysed));
    }

    [Fact]
    public void Progress_is_reported_during_a_single_large_file()
    {
        File.WriteAllText(_tree.Add("appsettings.json"), Settings(500), Encoding.UTF8);

        var (_, sink) = Scan(new ConfigurationScanner(new SteppingClock(TimeSpan.FromMilliseconds(10))));

        Assert.True(sink.Progress.Count >= 10, $"{sink.Progress.Count} reports");
    }
}
