using System.Text.Json;
using OutboundLens.Analyzer.Core.Protocol;

namespace OutboundLens.Analyzer.Core.Scanning;

/// <summary>
/// Groups a scan's output into batch notifications of at most 100 findings and 100 diagnostics, kept well
/// under the line limit. Pending items are sent before each progress notification and by <see cref="Flush"/>.
/// </summary>
internal sealed class BatchingScanSink(string id, Action<AnalyzerNotification> send) : IScanSink
{
    /// <summary>The most item bytes per batch; the rest of the 1 MiB line is room for the envelope.</summary>
    private const int MaxBatchBytes = RequestDispatcher.MaxLineBytes * 3 / 4;

    private List<ConfigurationFinding> _findings = [];
    private List<Diagnostic> _diagnostics = [];
    private int _bytes;

    public int FindingCount { get; private set; }

    public int DiagnosticCount { get; private set; }

    public void Report(ScanProgress progress)
    {
        Flush();
        send(new AnalyzerNotification { ProtocolVersion = ProtocolVersions.Current, Id = id, Progress = progress });
    }

    public void Add(ConfigurationFinding finding)
    {
        var size = JsonSerializer.SerializeToUtf8Bytes(finding, ProtocolJsonContext.Default.ConfigurationFinding).Length + 1;
        MakeRoom(size, _findings.Count);
        _findings.Add(finding);
        _bytes += size;
        FindingCount++;
    }

    public void Add(Diagnostic diagnostic)
    {
        var size = JsonSerializer.SerializeToUtf8Bytes(diagnostic, ProtocolJsonContext.Default.Diagnostic).Length + 1;
        MakeRoom(size, _diagnostics.Count);
        _diagnostics.Add(diagnostic);
        _bytes += size;
        DiagnosticCount++;
    }

    public void Flush()
    {
        if (_findings.Count == 0 && _diagnostics.Count == 0)
        {
            return;
        }

        var batch = new ScanBatch { Findings = _findings, Diagnostics = _diagnostics };
        _findings = [];
        _diagnostics = [];
        _bytes = 0;
        send(new AnalyzerNotification { ProtocolVersion = ProtocolVersions.Current, Id = id, Batch = batch });
    }

    private void MakeRoom(int size, int itemsOfThisType)
    {
        if (itemsOfThisType == ScanBatch.MaxItems || _bytes + size > MaxBatchBytes)
        {
            Flush();
        }
    }
}
