using OutboundLens.Analyzer.Core.Protocol;
using OutboundLens.Analyzer.Core.Scanning;
using OutboundLens.Analyzer.Source;
using OutboundLens.Analyzer.UnitTests.Configuration;

namespace OutboundLens.Analyzer.UnitTests.Source;

/// <summary>Runs the source scan over files written to a temporary folder.</summary>
internal sealed class SourceHarness : IDisposable
{
    private readonly TempTree _tree = new();

    public List<SourceFinding> Findings { get; } = [];

    public List<Diagnostic> Diagnostics { get; } = [];

    public List<ScanProgress> Progress { get; } = [];

    public string Root => _tree.Root;

    public void Dispose() => _tree.Dispose();

    public SourceHarness Add(string path, string content)
    {
        _tree.Add(path, content);
        return this;
    }

    public ScanSummary Scan(int budget = ScanLimits.MaxFindings, SourceScanner? scanner = null)
    {
        Findings.Clear();
        Diagnostics.Clear();
        Progress.Clear();
        return (scanner ?? new SourceScanner()).Scan([_tree.Root], new Sink(this), budget, TestContext.Current.CancellationToken);
    }

    /// <summary>The findings of one file of code.</summary>
    public static IReadOnlyList<SourceFinding> Find(string code)
    {
        using var harness = new SourceHarness();
        harness.Add("App.cs", code).Scan();
        return harness.Findings;
    }

    private sealed class Sink(SourceHarness harness) : IScanSink
    {
        public void Report(ScanProgress progress) => harness.Progress.Add(progress);

        public void Add(ConfigurationFinding finding) => throw new NotSupportedException();

        public void Add(SourceFinding finding) => harness.Findings.Add(finding);

        public void Add(Diagnostic diagnostic) => harness.Diagnostics.Add(diagnostic);
    }
}
