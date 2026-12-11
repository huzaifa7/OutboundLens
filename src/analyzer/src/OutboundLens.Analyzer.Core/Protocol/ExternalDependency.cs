namespace OutboundLens.Analyzer.Core.Protocol;

/// <summary>An external dependency. What it shows comes from its first finding, so nothing masked is copied.</summary>
public sealed record ExternalDependency
{
    public required string Id { get; init; }

    public required string Origin { get; init; }

    public required string Category { get; init; }

    public required bool Unresolved { get; init; }
}
