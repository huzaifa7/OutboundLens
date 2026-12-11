namespace OutboundLens.Analyzer.Core.Protocol;

/// <summary>A deployable application (specs/004-application-attribution/data-model.md).</summary>
public sealed record Application
{
    public required string Id { get; init; }

    public required string Name { get; init; }

    public required string Kind { get; init; }

    public required int WorkspaceFolder { get; init; }

    public required string ProjectPath { get; init; }

    /// <summary>The classification rule that decided it.</summary>
    public required string Rule { get; init; }
}
