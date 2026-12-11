namespace OutboundLens.Analyzer.Core.Protocol;

/// <summary>A project that could not be classified.</summary>
public sealed record ReviewProject
{
    public required string Id { get; init; }

    public required string Name { get; init; }

    public required int WorkspaceFolder { get; init; }

    public required string ProjectPath { get; init; }

    public required string Reason { get; init; }
}
