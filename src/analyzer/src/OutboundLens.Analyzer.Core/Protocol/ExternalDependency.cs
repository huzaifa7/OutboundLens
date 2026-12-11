using System.Text.Json.Serialization;

namespace OutboundLens.Analyzer.Core.Protocol;

/// <summary>An external dependency. What it shows comes from its first finding, so nothing masked is copied.</summary>
public sealed record ExternalDependency
{
    public required string Id { get; init; }

    public required string Category { get; init; }

    /// <summary>The specific product, where the evidence shows it.</summary>
    [JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)]
    public string? Product { get; init; }

    public required string Status { get; init; }
}
