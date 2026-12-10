using System.Text.Json.Serialization;

namespace OutboundLens.Analyzer.Core.Protocol;

/// <summary>
/// One reference to something external, found in production source code
/// (specs/003-source-code-discovery/data-model.md). Every text member is masked output or fixed catalogue
/// text. Only the source finding factory in the Source library may create one.
/// </summary>
public sealed record SourceFinding
{
    public required string Id { get; init; }

    public required string GroupKey { get; init; }

    public required string Status { get; init; }

    public required string Category { get; init; }

    public required string LiteralType { get; init; }

    public required string Label { get; init; }

    public required string MaskedValue { get; init; }

    public required string PatternId { get; init; }

    public required string Api { get; init; }

    public required SourceLocation Location { get; init; }

    [JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)]
    public SourceLocation? DeclaredAt { get; init; }

    public required int WorkspaceFolder { get; init; }

    [JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)]
    public string? ContainingType { get; init; }

    [JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)]
    public string? ContainingMember { get; init; }

    public required bool IsLocal { get; init; }

    public required bool IsGitIgnored { get; init; }

    [JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)]
    public SourceReference? Reference { get; init; }
}

/// <summary>What an unresolved source finding points at. The analyzer never resolves it.</summary>
public sealed record SourceReference
{
    public required string Type { get; init; }

    [JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)]
    public string? Name { get; init; }
}
