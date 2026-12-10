namespace OutboundLens.Analyzer.Attribution.Projects;

/// <summary>A property's value, and whether it depends on something that is not evaluated.</summary>
internal readonly record struct Setting(string Value, bool IsUncertain);

/// <summary>The paths and patterns of one item that adds files to a project, as written.</summary>
internal sealed record IncludeItem(IReadOnlyList<string> Include, IReadOnlyList<string> Exclude);

/// <summary>
/// What classification and attribution need to know about one project (data-model.md ProjectFacts). Names are compared
/// without regard to case.
/// </summary>
internal sealed record ProjectFacts
{
    public bool IsReadable { get; init; } = true;

    public bool IsTest { get; init; }

    public IReadOnlySet<string> Sdks { get; init; } = new HashSet<string>(StringComparer.OrdinalIgnoreCase);

    /// <summary>The project's properties over those of the nearest shared settings file.</summary>
    public IReadOnlyDictionary<string, Setting> Properties { get; init; } = new Dictionary<string, Setting>(StringComparer.OrdinalIgnoreCase);

    /// <summary>The project's packages, and those the shared files give it without a condition.</summary>
    public IReadOnlySet<string> Packages { get; init; } = new HashSet<string>(StringComparer.OrdinalIgnoreCase);

    /// <summary>The project imports a file that is not read.</summary>
    public bool HasImport { get; init; }

    public bool SharedTargetsSetOutputType { get; init; }

    /// <summary>The certain <c>Compile</c>, <c>Content</c> and <c>None</c> items that include files.</summary>
    public IReadOnlyList<IncludeItem> Includes { get; init; } = [];

    /// <summary>The paths of the certain project references that bring the other project's assembly.</summary>
    public IReadOnlyList<string> References { get; init; } = [];

    public Setting? Property(string name) => Properties.TryGetValue(name, out var setting) ? setting : null;
}
