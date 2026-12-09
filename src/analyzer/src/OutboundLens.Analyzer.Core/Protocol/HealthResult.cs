namespace OutboundLens.Analyzer.Core.Protocol;

/// <summary>The F0 placeholder health result (data-model.md HealthResult). Carries no business data.</summary>
public sealed record HealthResult : AnalyzerResult
{
    public required string Status { get; init; }

    public required bool Placeholder { get; init; }

    public required string AnalyzerVersion { get; init; }

    public required string RuntimeVersion { get; init; }

    public required IReadOnlyList<string> SupportedProtocolVersions { get; init; }

    /// <summary>Always empty in F0.</summary>
    public required IReadOnlyList<string> Capabilities { get; init; }
}
