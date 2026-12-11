using OutboundLens.Analyzer.Attribution.Classification;

namespace OutboundLens.Analyzer.Attribution.Ownership;

/// <summary>Which projects refer to which (attribution rules section 3), and so who reaches a library.</summary>
internal sealed class LibraryReach
{
    private static readonly string[] _projectExtensions = [".csproj", ".fsproj", ".vbproj"];

    /// <summary>The projects that refer directly to each project, tests left out.</summary>
    private readonly Dictionary<WorkspaceFile, List<WorkspaceProject>> _referrers = [];

    private readonly Dictionary<WorkspaceProject, IReadOnlyList<WorkspaceProject>> _reaching = [];

    private readonly List<WorkspaceProject> _withMissingReferences = [];

    /// <param name="roots">The workspace folders.</param>
    /// <param name="matcher">The files of those folders.</param>
    /// <param name="projects">The C# projects of all folders.</param>
    /// <param name="beat">Called between references.</param>
    public LibraryReach(IReadOnlyList<string> roots, IncludeMatcher matcher, IReadOnlyList<WorkspaceProject> projects, Action beat)
    {
        foreach (var project in projects.Where(p => p.Classification.Category != ProjectCategory.Test))
        {
            var directory = Path.Combine(roots[project.Folder], Path.GetDirectoryName(project.RelativePath)!);
            var targets = new HashSet<WorkspaceFile>();
            var missing = false;
            foreach (var reference in project.Facts.References)
            {
                beat();
                var found = matcher.Match(directory, reference).Where(IsProject).ToList();
                missing |= found.Count == 0;
                targets.UnionWith(found);
            }

            if (missing)
            {
                _withMissingReferences.Add(project);
            }

            targets.Remove(new WorkspaceFile(project.Folder, project.RelativePath));
            foreach (var target in targets)
            {
                if (!_referrers.TryGetValue(target, out var referrers))
                {
                    _referrers[target] = referrers = [];
                }

                referrers.Add(project);
            }
        }
    }

    /// <summary>The projects with a reference to something that is not a project in the workspace.</summary>
    public IReadOnlyList<WorkspaceProject> WithMissingReferences => _withMissingReferences;

    /// <summary>How many projects, other than tests, refer to this one themselves.</summary>
    public int DirectReferrers(WorkspaceProject project) => Referrers(project).Count;

    /// <summary>
    /// The applications that refer to the library, themselves or through other libraries, in project order.
    /// </summary>
    public IReadOnlyList<WorkspaceProject> ApplicationsReaching(WorkspaceProject library)
    {
        if (_reaching.TryGetValue(library, out var known))
        {
            return known;
        }

        var applications = new List<WorkspaceProject>();
        var seen = new HashSet<WorkspaceProject> { library };
        var pending = new Queue<WorkspaceProject>([library]);
        while (pending.TryDequeue(out var current))
        {
            foreach (var referrer in Referrers(current).Where(seen.Add))
            {
                if (referrer.Classification.Category == ProjectCategory.Application)
                {
                    applications.Add(referrer);
                }
                else if (referrer.Classification.Category == ProjectCategory.Library)
                {
                    pending.Enqueue(referrer);
                }
            }
        }

        applications.Sort((a, b) => a.Folder != b.Folder ? a.Folder.CompareTo(b.Folder) : string.CompareOrdinal(a.RelativePath, b.RelativePath));
        return _reaching[library] = applications;
    }

    private List<WorkspaceProject> Referrers(WorkspaceProject project) =>
        _referrers.GetValueOrDefault(new WorkspaceFile(project.Folder, project.RelativePath)) ?? [];

    private static bool IsProject(WorkspaceFile file) =>
        _projectExtensions.Any(e => file.RelativePath.EndsWith(e, StringComparison.OrdinalIgnoreCase));
}
