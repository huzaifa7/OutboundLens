using System.Text.Json;
using System.Text.Json.Serialization.Metadata;
using OutboundLens.Analyzer.Core.Protocol;

namespace OutboundLens.Analyzer.Core.Scanning;

/// <summary>
/// Groups a scan's output into batch notifications of at most 100 items of each type, kept well under the
/// line limit. Pending items are sent before each progress notification and by <see cref="Flush"/>.
/// </summary>
internal sealed class BatchingScanSink(string id, Action<AnalyzerNotification> send) : IScanSink, IAttributionSink
{
    /// <summary>The most item bytes per batch; the rest of the 1 MiB line is room for the envelope.</summary>
    private const int MaxBatchBytes = RequestDispatcher.MaxLineBytes * 3 / 4;

    private readonly List<ConfigurationFinding> _allFindings = [];
    private readonly List<SourceFinding> _allSourceFindings = [];
    private List<ConfigurationFinding> _findings = [];
    private List<SourceFinding> _sourceFindings = [];
    private List<Diagnostic> _diagnostics = [];
    private List<Application> _applications = [];
    private List<ReviewProject> _reviewProjects = [];
    private List<ExternalDependency> _dependencies = [];
    private List<AttributionRecord> _attributions = [];
    private List<Unassigned> _unassigned = [];
    private int _bytes;
    private bool _limitReported;
    private ScanProgress? _lastProgress;
    private int _earlierDirectories;
    private int _earlierFiles;
    private int _earlierFindings;

    /// <summary>The configuration and source findings added so far.</summary>
    public int FindingCount { get; private set; }

    public int DiagnosticCount { get; private set; }

    public int ApplicationCount { get; private set; }

    public int ProjectFilesFound { get; private set; }

    /// <summary>Every finding added, for attribution.</summary>
    public ScannedFindings Findings => new(_allFindings, _allSourceFindings);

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
        SendProgress(_lastProgress);
    }

    public void Heartbeat()
    {
        Flush();
        SendProgress(_lastProgress ?? new ScanProgress { DirectoriesVisited = 0, FilesAnalysed = 0, FindingsSoFar = FindingCount });
    }

    public void Add(ConfigurationFinding finding)
    {
        Add(finding, ProtocolJsonContext.Default.ConfigurationFinding, () => _findings);
        _allFindings.Add(finding);
        FindingCount++;
    }

    public void Add(SourceFinding finding)
    {
        Add(finding, ProtocolJsonContext.Default.SourceFinding, () => _sourceFindings);
        _allSourceFindings.Add(finding);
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

        Add(diagnostic, ProtocolJsonContext.Default.Diagnostic, () => _diagnostics);
        DiagnosticCount++;
    }

    public void ProjectFiles(int count) => ProjectFilesFound = count;

    public void Add(Application application)
    {
        Add(application, ProtocolJsonContext.Default.Application, () => _applications);
        ApplicationCount++;
    }

    public void Add(ReviewProject project) => Add(project, ProtocolJsonContext.Default.ReviewProject, () => _reviewProjects);

    public void Add(ExternalDependency dependency) => Add(dependency, ProtocolJsonContext.Default.ExternalDependency, () => _dependencies);

    public void Add(AttributionRecord attribution) => Add(attribution, ProtocolJsonContext.Default.AttributionRecord, () => _attributions);

    public void Add(Unassigned unassigned) => Add(unassigned, ProtocolJsonContext.Default.Unassigned, () => _unassigned);

    public void Flush()
    {
        if (_findings.Count + _sourceFindings.Count + _diagnostics.Count + _applications.Count
            + _reviewProjects.Count + _dependencies.Count + _attributions.Count + _unassigned.Count == 0)
        {
            return;
        }

        var batch = new ScanBatch
        {
            Findings = _findings,
            SourceFindings = NullIfEmpty(_sourceFindings),
            Diagnostics = _diagnostics,
            Applications = NullIfEmpty(_applications),
            ReviewProjects = NullIfEmpty(_reviewProjects),
            Dependencies = NullIfEmpty(_dependencies),
            Attributions = NullIfEmpty(_attributions),
            Unassigned = NullIfEmpty(_unassigned),
        };
        _findings = [];
        _sourceFindings = [];
        _diagnostics = [];
        _applications = [];
        _reviewProjects = [];
        _dependencies = [];
        _attributions = [];
        _unassigned = [];
        _bytes = 0;
        send(new AnalyzerNotification { ProtocolVersion = ProtocolVersions.Current, Id = id, Batch = batch });
    }

    private static List<T>? NullIfEmpty<T>(List<T> items) => items.Count == 0 ? null : items;

    private void SendProgress(ScanProgress progress) =>
        send(new AnalyzerNotification { ProtocolVersion = ProtocolVersions.Current, Id = id, Progress = progress });

    /// <summary>Adds an item to its list, sending what is pending first if it would not fit.</summary>
    /// <param name="item">The item.</param>
    /// <param name="type">How to measure it.</param>
    /// <param name="pending">The list for its type, which a flush replaces.</param>
    private void Add<T>(T item, JsonTypeInfo<T> type, Func<List<T>> pending)
    {
        var size = JsonSerializer.SerializeToUtf8Bytes(item, type).Length + 1;
        if (pending().Count == ScanBatch.MaxItems || _bytes + size > MaxBatchBytes)
        {
            Flush();
        }

        pending().Add(item);
        _bytes += size;
    }
}
