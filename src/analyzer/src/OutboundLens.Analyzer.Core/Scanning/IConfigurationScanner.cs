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

/// <summary>Receives a scan's output.</summary>
public interface IScanSink
{
    void Report(ScanProgress progress);

    void Add(ConfigurationFinding finding);

    void Add(Diagnostic diagnostic);
}
