namespace OutboundLens.Analyzer.Attribution.Classification;

internal enum ProjectCategory
{
    Application,
    Library,
    Test,
    Tooling,
    NeedsReview,
}

/// <summary>What a project is, and the rule that decided it.</summary>
internal sealed record ProjectClassification(ProjectCategory Category, string Rule)
{
    /// <summary>The application type; only an application has one.</summary>
    public string? Kind { get; init; }

    /// <summary>Why it needs review; only such a project has one.</summary>
    public string? ReviewReason { get; init; }
}
