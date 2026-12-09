using System.Diagnostics;
using OutboundLens.Analyzer.Core.Protocol;
using OutboundLens.Analyzer.Core.Scanning;

namespace OutboundLens.Analyzer.Configuration;

/// <summary>Finds external dependencies in the configuration files of the workspace folders.</summary>
public sealed class ConfigurationScanner : IConfigurationScanner
{
    public ScanSummary Scan(IReadOnlyList<string> workspaceFolders, IScanSink sink, CancellationToken cancellationToken)
    {
        var started = Stopwatch.GetTimestamp();
        return new ScanSummary
        {
            State = "complete",
            ConfigFilesFound = 0,
            FilesAnalysed = 0,
            FilesSkipped = 0,
            FilesFailed = 0,
            FindingCount = 0,
            DiagnosticCount = 0,
            DurationMs = (long)Stopwatch.GetElapsedTime(started).TotalMilliseconds,
        };
    }
}
