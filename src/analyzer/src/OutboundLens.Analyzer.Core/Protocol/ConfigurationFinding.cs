using System.Text.Json.Serialization;

namespace OutboundLens.Analyzer.Core.Protocol;

/// <summary>
/// One external value, or one unresolved reference (specs/002-config-discovery/data-model.md). Every text
/// member is masked output. Only the finding factory in the Configuration library may create one.
/// </summary>
public sealed record ConfigurationFinding
{
    public required string Id { get; init; }

    public required string Status { get; init; }

    public required string Kind { get; init; }

    public required string Label { get; init; }

    public required string MaskedValue { get; init; }

    public required SourceLocation Location { get; init; }

    public required int WorkspaceFolder { get; init; }

    public required string ConfigKeyPath { get; init; }

    [JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)]
    public string? EnvironmentVariant { get; init; }

    public required bool IsLocal { get; init; }

    public required bool IsGitIgnored { get; init; }

    [JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)]
    public IReadOnlyList<ConfigurationReference>? References { get; init; }
}

/// <summary>A value that points elsewhere. The analyzer never resolves it.</summary>
public sealed record ConfigurationReference
{
    public required string Type { get; init; }

    [JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)]
    public string? Name { get; init; }
}

/// <summary>A workspace-relative POSIX path with a position where known (source-location.schema.json).</summary>
public sealed record SourceLocation
{
    public required string FilePath { get; init; }

    [JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)]
    public int? Line { get; init; }

    [JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)]
    public int? Column { get; init; }

    [JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)]
    public int? EndLine { get; init; }

    [JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)]
    public int? EndColumn { get; init; }
}

/// <summary>A problem to show the user (diagnostic.schema.json). The message is fixed text.</summary>
public sealed record Diagnostic
{
    public required string Code { get; init; }

    public required string Severity { get; init; }

    public required string Message { get; init; }

    public required string Source { get; init; }

    [JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)]
    public SourceLocation? Location { get; init; }

    [JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)]
    public int? WorkspaceFolder { get; init; }
}
