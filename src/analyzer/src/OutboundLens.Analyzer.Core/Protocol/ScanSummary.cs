namespace OutboundLens.Analyzer.Core.Protocol;

/// <summary>The final result of a configuration or workspace scan (scan-summary.schema.json).</summary>
public sealed record ScanSummary : AnalyzerResult
{
    public required string State { get; init; }

    /// <summary>Applications identified; only a workspace scan has it.</summary>
    [System.Text.Json.Serialization.JsonIgnore(Condition = System.Text.Json.Serialization.JsonIgnoreCondition.WhenWritingNull)]
    public int? ApplicationCount { get; init; }

    public required int ConfigFilesFound { get; init; }

    /// <summary>Production source files found; only a workspace scan has it.</summary>
    [System.Text.Json.Serialization.JsonIgnore(Condition = System.Text.Json.Serialization.JsonIgnoreCondition.WhenWritingNull)]
    public int? SourceFilesFound { get; init; }

    /// <summary>C# project files found; only a workspace scan has it.</summary>
    [System.Text.Json.Serialization.JsonIgnore(Condition = System.Text.Json.Serialization.JsonIgnoreCondition.WhenWritingNull)]
    public int? ProjectFilesFound { get; init; }

    public required int FilesAnalysed { get; init; }

    public required int FilesSkipped { get; init; }

    public required int FilesFailed { get; init; }

    public required int FindingCount { get; init; }

    public required int DiagnosticCount { get; init; }

    public required long DurationMs { get; init; }
}
