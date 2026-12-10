using System.Text.Json.Serialization;

namespace OutboundLens.Analyzer.Core.Protocol;

/// <summary>A line sent before a scan's response: exactly one of <see cref="Progress"/> or <see cref="Batch"/>.</summary>
public sealed record AnalyzerNotification
{
    public required string ProtocolVersion { get; init; }

    public required string Id { get; init; }

    [JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)]
    public ScanProgress? Progress { get; init; }

    [JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)]
    public ScanBatch? Batch { get; init; }
}

/// <summary>How far a scan has got.</summary>
public sealed record ScanProgress
{
    public required int DirectoriesVisited { get; init; }

    public required int FilesAnalysed { get; init; }

    public required int FindingsSoFar { get; init; }
}

/// <summary>Findings, diagnostics and attribution records, at most 100 of each.</summary>
public sealed record ScanBatch
{
    public const int MaxItems = 100;

    public required IReadOnlyList<ConfigurationFinding> Findings { get; init; }

    [JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)]
    public IReadOnlyList<SourceFinding>? SourceFindings { get; init; }

    public required IReadOnlyList<Diagnostic> Diagnostics { get; init; }

    [JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)]
    public IReadOnlyList<Application>? Applications { get; init; }

    [JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)]
    public IReadOnlyList<ReviewProject>? ReviewProjects { get; init; }

    [JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)]
    public IReadOnlyList<ExternalDependency>? Dependencies { get; init; }

    [JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)]
    public IReadOnlyList<AttributionRecord>? Attributions { get; init; }

    [JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)]
    public IReadOnlyList<Unassigned>? Unassigned { get; init; }
}
