namespace OutboundLens.Analyzer.Source.Projects;

/// <summary>
/// What the source scan knows about one project (data-model.md ProjectModel). All paths are relative to the
/// workspace folder, with forward slashes.
/// </summary>
internal sealed record ProjectModel
{
    /// <summary>The project file, or null for the files that belong to no project.</summary>
    public string? ProjectPath { get; init; }

    /// <summary>The source files whose nearest project folder is this one.</summary>
    public required IReadOnlyList<string> Files { get; init; }

    /// <summary>Source files named one by one in <c>Compile Include</c>.</summary>
    public IReadOnlyList<string> IncludedFiles { get; init; } = [];

    /// <summary>Namespaces every file of the project imports without saying so.</summary>
    public IReadOnlySet<string> ImportedNamespaces { get; init; } = new HashSet<string>(StringComparer.Ordinal);

    /// <summary>The project files this one references.</summary>
    public IReadOnlyList<string> References { get; init; } = [];

    public bool IsTest { get; init; }
}
