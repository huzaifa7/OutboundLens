using OutboundLens.Analyzer.Configuration;
using OutboundLens.Analyzer.Core.Protocol;
using OutboundLens.Analyzer.Core.Scanning;

namespace OutboundLens.Analyzer.UnitTests.Configuration;

/// <summary>Feature 8, FR-014: a file that is deleted, moved or locked after it was found does not stop the scan.</summary>
public sealed class FileChangesDuringScanTests : IDisposable
{
    private readonly TempTree _tree = new();

    public void Dispose() => _tree.Dispose();

    /// <summary>Runs <paramref name="onFirstFinding"/> as soon as the first result is reported, while the scan is still reading.</summary>
    private sealed class Sink(Action onFirstFinding) : IScanSink
    {
        private bool _changed;

        public List<ConfigurationFinding> Findings { get; } = [];

        public List<Diagnostic> Diagnostics { get; } = [];

        public void Report(ScanProgress progress)
        {
        }

        public void Add(ConfigurationFinding finding)
        {
            Findings.Add(finding);
            if (!_changed)
            {
                _changed = true;
                onFirstFinding();
            }
        }

        public void Add(SourceFinding finding) => throw new NotSupportedException();

        public void Add(Diagnostic diagnostic) => Diagnostics.Add(diagnostic);
    }

    private static string Settings(string host) => $$"""{ "Api": { "Url": "https://{{host}}.invalid" } }""";

    private (ScanSummary Summary, Sink Sink) ScanWhile(Action change)
    {
        var sink = new Sink(change);
        var summary = new ConfigurationScanner().Scan([_tree.Root], sink, TestContext.Current.CancellationToken);
        return (summary, sink);
    }

    [Fact]
    public void A_file_deleted_after_it_was_found_is_reported_and_the_rest_are_read()
    {
        _tree.Add("a-first/appsettings.json", Settings("first"));
        var doomed = _tree.Add("b-deleted/appsettings.json", Settings("deleted"));
        _tree.Add("c-last/appsettings.json", Settings("last"));

        var (summary, sink) = ScanWhile(() => File.Delete(doomed));

        Assert.Equal(["https://first.invalid", "https://last.invalid"], sink.Findings.Select(f => f.MaskedValue));
        var diagnostic = Assert.Single(sink.Diagnostics);
        Assert.Equal(("scan.file_unreadable", "b-deleted/appsettings.json"), (diagnostic.Code, diagnostic.Location?.FilePath));
        Assert.Equal("partial", summary.State);
        Assert.Equal(1, summary.FilesFailed);
    }

    [Fact]
    public void A_file_moved_after_it_was_found_is_reported_and_the_rest_are_read()
    {
        _tree.Add("a-first/appsettings.json", Settings("first"));
        var moved = _tree.Add("b-moved/appsettings.json", Settings("moved"));
        _tree.Add("c-last/appsettings.json", Settings("last"));

        var (summary, sink) = ScanWhile(() => File.Move(moved, moved + ".old"));

        Assert.Equal(["https://first.invalid", "https://last.invalid"], sink.Findings.Select(f => f.MaskedValue));
        Assert.Equal("scan.file_unreadable", Assert.Single(sink.Diagnostics).Code);
        Assert.Equal("partial", summary.State);
    }

    [Fact]
    public void A_folder_deleted_after_it_was_found_costs_only_its_own_files()
    {
        _tree.Add("a-first/appsettings.json", Settings("first"));
        _tree.Add("b-gone/appsettings.json", Settings("one"));
        _tree.Add("b-gone/sub/appsettings.json", Settings("two"));
        _tree.Add("c-last/appsettings.json", Settings("last"));

        var (summary, sink) = ScanWhile(() => Directory.Delete(Path.Combine(_tree.Root, "b-gone"), recursive: true));

        Assert.Equal(["https://first.invalid", "https://last.invalid"], sink.Findings.Select(f => f.MaskedValue));
        Assert.Equal(2, sink.Diagnostics.Count(d => d.Code == "scan.file_unreadable"));
        Assert.Equal("partial", summary.State);
    }

    [Fact]
    public void A_file_that_a_diagnostic_names_gives_no_text_of_its_content()
    {
        _tree.Add("a-first/appsettings.json", Settings("first"));
        var doomed = _tree.Add("b-deleted/appsettings.json", """{ "Password": "OUTBOUNDLENS_CANARY_SECRET" }""");

        var (_, sink) = ScanWhile(() => File.Delete(doomed));

        Assert.DoesNotContain(sink.Diagnostics, d => d.Message.Contains("OUTBOUNDLENS_CANARY", StringComparison.Ordinal));
    }
}
