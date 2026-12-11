namespace OutboundLens.Analyzer.Attribution.Ownership;

/// <summary>For one file: the project that owns it, if exactly one, and the projects that include it.</summary>
/// <param name="Owner">The owning project.</param>
/// <param name="SeveralInFolder">The nearest folder with a project file holds more than one.</param>
/// <param name="IncludedBy">The projects whose items name the file, in project order.</param>
internal sealed record Ownership(WorkspaceProject? Owner, bool SeveralInFolder, IReadOnlyList<WorkspaceProject> IncludedBy);

/// <summary>Which projects a file belongs to (attribution rules section 4).</summary>
internal sealed class FileOwnership
{
    private static readonly string[] _projectExtensions = [".csproj", ".fsproj", ".vbproj"];

    /// <summary>The project files of each directory that has any.</summary>
    private readonly Dictionary<WorkspaceFile, List<string>> _projectFiles = [];

    private readonly Dictionary<WorkspaceFile, WorkspaceProject> _projects;

    private readonly Dictionary<WorkspaceFile, List<WorkspaceProject>> _included = [];

    /// <param name="roots">The workspace folders.</param>
    /// <param name="files">The files of each folder, relative to it.</param>
    /// <param name="matcher">Matches what projects write against those files.</param>
    /// <param name="projects">The C# projects of all folders.</param>
    /// <param name="beat">Called between patterns.</param>
    public FileOwnership(
        IReadOnlyList<string> roots,
        IReadOnlyList<IReadOnlyList<string>> files,
        IncludeMatcher matcher,
        IReadOnlyList<WorkspaceProject> projects,
        Action beat)
    {
        _projects = projects.ToDictionary(p => new WorkspaceFile(p.Folder, p.RelativePath));
        for (var folder = 0; folder < files.Count; folder++)
        {
            foreach (var path in files[folder])
            {
                if (_projectExtensions.Any(e => path.EndsWith(e, StringComparison.OrdinalIgnoreCase)))
                {
                    var directory = new WorkspaceFile(folder, DirectoryOf(path));
                    if (!_projectFiles.TryGetValue(directory, out var found))
                    {
                        _projectFiles[directory] = found = [];
                    }

                    found.Add(path);
                }
            }
        }

        foreach (var project in projects.Where(p => !IsTest(p)))
        {
            var directory = Path.Combine(roots[project.Folder], DirectoryOf(project.RelativePath));
            var included = new HashSet<WorkspaceFile>();
            foreach (var item in project.Facts.Includes)
            {
                beat();
                var matched = item.Include.SelectMany(p => matcher.Match(directory, p)).ToHashSet();
                foreach (var pattern in item.Exclude)
                {
                    beat();
                    matched.ExceptWith(matcher.Match(directory, pattern));
                }

                included.UnionWith(matched);
            }

            foreach (var file in included)
            {
                if (!_included.TryGetValue(file, out var by))
                {
                    _included[file] = by = [];
                }

                by.Add(project);
            }
        }
    }

    public Ownership Of(int folder, string relativePath)
    {
        IReadOnlyList<WorkspaceProject> includedBy = _included.GetValueOrDefault(new WorkspaceFile(folder, relativePath)) ?? [];
        for (var directory = DirectoryOf(relativePath); ; directory = DirectoryOf(directory))
        {
            if (_projectFiles.TryGetValue(new WorkspaceFile(folder, directory), out var found))
            {
                // A project file in another language is not in the list of projects, so owns nothing.
                var owner = found.Count == 1 ? _projects.GetValueOrDefault(new WorkspaceFile(folder, found[0])) : null;
                return new Ownership(owner is null || IsTest(owner) ? null : owner, found.Count > 1, includedBy);
            }

            if (directory.Length == 0)
            {
                return new Ownership(null, false, includedBy);
            }
        }
    }

    private static bool IsTest(WorkspaceProject project) => project.Classification.Category == Classification.ProjectCategory.Test;

    /// <summary>The path's directory, empty for the workspace folder itself.</summary>
    private static string DirectoryOf(string path) => path[..Math.Max(path.LastIndexOf('/'), 0)];
}
