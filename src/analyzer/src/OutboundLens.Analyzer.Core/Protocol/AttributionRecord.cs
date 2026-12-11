using System.Text.Json.Serialization;

namespace OutboundLens.Analyzer.Core.Protocol;

/// <summary>
/// An application's relationship to a dependency (attribution.schema.json): static evidence, not a claim
/// that the application calls it.
/// </summary>
public sealed record AttributionRecord
{
    public const int MaxFindingIds = 100;

    public required string ApplicationId { get; init; }

    public required string DependencyId { get; init; }

    public required string Via { get; init; }

    /// <summary>The library the evidence is in; present exactly when <see cref="Via"/> is <c>library</c>.</summary>
    [JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)]
    public string? Library { get; init; }

    /// <summary>True when these findings read, by name, a setting that the dependency's configuration declares; otherwise absent.</summary>
    [JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingDefault)]
    public bool MatchedBySettingName { get; init; }

    public required IReadOnlyList<string> FindingIds { get; init; }
}
