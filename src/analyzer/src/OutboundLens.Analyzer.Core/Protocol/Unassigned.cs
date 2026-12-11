using System.Text.Json.Serialization;

namespace OutboundLens.Analyzer.Core.Protocol;

/// <summary>Evidence of a dependency that no application can be shown to have, with the reason.</summary>
public sealed record Unassigned
{
    public required string DependencyId { get; init; }

    public required string Status { get; init; }

    public required string Reason { get; init; }

    [JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)]
    public string? Project { get; init; }

    public required IReadOnlyList<string> FindingIds { get; init; }
}
