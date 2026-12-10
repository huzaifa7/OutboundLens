using System.Text.Json;
using OutboundLens.Analyzer.Core.Protocol;

namespace OutboundLens.Analyzer.Core.Scanning;

/// <summary>
/// Groups a scan's output into batch notifications of at most 100 items of each type, kept well under the
/// line limit. Pending items are sent before each progress notification and by <see cref="Flush"/>.
/// </summary>
internal sealed class BatchingScanSink(string id, Action<AnalyzerNotification> send) : IScanSink
{
    /// <summary>The most item bytes per batch; the rest of the 1 MiB line is room for the envelope.</summary>
    private const int MaxBatchBytes = RequestDispatcher.MaxLineBytes * 3 / 4;

    private List<ConfigurationFinding> _findings = [];
    private List<SourceFinding> _sourceFindings = [];
    private List<Diagnostic> _diagnostics = [];
    private int _bytes;
    private bool _limitReported;
    private ScanProgress? _lastProgress;
    private int _earlierDirectories;
    private int _earlierFiles;
    private int _earlierFindings;

    /// <summary>The configuration and source findings added so far.</summary>
    public int FindingCount { get; private set; }

    public int DiagnosticCount { get; private set; }

    /// <summary>
    /// Starts a second scan in the same request: later progress adds its counts to what has been done so far.
    /// </summary>
    public void BeginNextScan(int filesAnalysed)
    {
        Flush();
        _earlierDirectories = _lastProgress?.DirectoriesVisited ?? 0;
        _earlierFiles = filesAnalysed;
        _earlierFindings = FindingCount;
    }

    public void Report(ScanProgress progress)
    {
        Flush();
        _lastProgress = new ScanProgress
        {
            DirectoriesVisited = Math.Max(_earlierDirectories, progress.DirectoriesVisited),
            FilesAnalysed = _earlierFiles + progress.FilesAnalysed,
            FindingsSoFar = _earlierFindings + progress.FindingsSoFar,
        };
        send(new AnalyzerNotification { ProtocolVersion = ProtocolVersions.Current, Id = id, Progress = _lastProgress });
    }

    public void Add(ConfigurationFinding finding)
    {
        var size = JsonSerializer.SerializeToUtf8Bytes(finding, ProtocolJsonContext.Default.ConfigurationFinding).Length + 1;
        MakeRoom(size, _findings.Count);
        _findings.Add(finding);
        _bytes += size;
        FindingCount++;
    }

    public void Add(SourceFinding finding)
    {
        var size = JsonSerializer.SerializeToUtf8Bytes(finding, ProtocolJsonContext.Default.SourceFinding).Length + 1;
        MakeRoom(size, _sourceFindings.Count);
        _sourceFindings.Add(finding);
        _bytes += size;
        FindingCount++;
    }

    public void Add(Diagnostic diagnostic)
    {
        if (diagnostic.Code == ScanLimits.ResultLimitReachedCode)
        {
            if (_limitReported)
            {
                return;
            }

            _limitReported = true;
        }

        var size = JsonSerializer.SerializeToUtf8Bytes(diagnostic, ProtocolJsonContext.Default.Diagnostic).Length + 1;
        MakeRoom(size, _diagnostics.Count);
        _diagnostics.Add(diagnostic);
        _bytes += size;
        DiagnosticCount++;
    }

    public void Flush()
    {
        if (_findings.Count == 0 && _sourceFindings.Count == 0 && _diagnostics.Count == 0)
        {
            return;
        }

        var batch = new ScanBatch
        {
            Findings = _findings,
            SourceFindings = _sourceFindings.Count == 0 ? null : _sourceFindings,
            Diagnostics = _diagnostics,
        };
        _findings = [];
        _sourceFindings = [];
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
