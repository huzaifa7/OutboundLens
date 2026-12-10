using OutboundLens.Analyzer.Core.Protocol;

namespace OutboundLens.Analyzer.Core.Scanning;

/// <summary>Scans workspace folders for configuration. Implemented outside Core, which reads no files.</summary>
public interface IConfigurationScanner
{
    /// <summary>
    /// Sends findings and diagnostics to <paramref name="sink"/> as they are found, ordered by folder, path,
    /// line and column. The finding and diagnostic counts of the returned summary are filled in by the caller
    /// from what was actually sent.
    /// </summary>
    ScanSummary Scan(IReadOnlyList<string> workspaceFolders, IScanSink sink, CancellationToken cancellationToken);
}

/// <summary>Scans workspace folders' production source code. Implemented outside Core, which reads no files.</summary>
public interface ISourceScanner
{
    /// <summary>
    /// As <see cref="IConfigurationScanner.Scan"/>, sending at most <paramref name="findingBudget"/> findings:
    /// what the configuration scan of the same request left of <see cref="ScanLimits.MaxFindings"/>.
    /// </summary>
    ScanSummary Scan(IReadOnlyList<string> workspaceFolders, IScanSink sink, int findingBudget, CancellationToken cancellationToken);
}

/// <summary>Limits shared by the scans.</summary>
public static class ScanLimits
{
    /// <summary>The most findings one request returns.</summary>
    public const int MaxFindings = 10_000;

    /// <summary>The diagnostic saying the limit was reached; sent at most once per request.</summary>
    public const string ResultLimitReachedCode = "scan.result_limit_reached";
}

/// <summary>Receives a scan's output.</summary>
public interface IScanSink
{
    void Report(ScanProgress progress);

    void Add(ConfigurationFinding finding);

    void Add(SourceFinding finding);

    void Add(Diagnostic diagnostic);
}
