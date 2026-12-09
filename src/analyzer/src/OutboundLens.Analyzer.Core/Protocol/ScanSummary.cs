namespace OutboundLens.Analyzer.Core.Protocol;

/// <summary>The final result of a configuration scan (scan-summary.schema.json).</summary>
public sealed record ScanSummary : AnalyzerResult
{
    public required string State { get; init; }

    public required int ConfigFilesFound { get; init; }

    public required int FilesAnalysed { get; init; }

    public required int FilesSkipped { get; init; }

    public required int FilesFailed { get; init; }

    public required int FindingCount { get; init; }

    public required int DiagnosticCount { get; init; }

    public required long DurationMs { get; init; }
}
