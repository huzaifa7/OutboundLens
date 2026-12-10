using OutboundLens.Analyzer.Attribution.Classification;
using OutboundLens.Analyzer.Attribution.Ownership;
using OutboundLens.Analyzer.Core.Protocol;
using OutboundLens.Analyzer.Core.Scanning;

namespace OutboundLens.Analyzer.Attribution;

/// <summary>
/// Gathers, finding by finding, the dependencies and who has them (attribution rules sections 5 to 7).
/// Everything is kept in the order of its first finding.
/// </summary>
internal sealed class Relationships(FileOwnership ownership, LibraryReach libraries, int maxLinks)
{
    private const string Own = "own";

    private const string Included = "included";

    private const string Library = "library";

    private const string Unattributed = "unattributed";

    private const string Shared = "shared";

    private sealed record AttributionKey(string ApplicationId, string DependencyId, string Via, string? Library);

    private sealed record UnassignedKey(string DependencyId, string Status, string Reason, string? Project);

    private readonly OrderedDictionary<string, ExternalDependency> _dependencies = [];

    private readonly Grouped<AttributionKey> _attributions = new();

    private readonly Grouped<UnassignedKey> _unassigned = new();

    private int _links;

    /// <summary>
    /// A finding did not fit within the limit. It and every later one that an application has are listed as
    /// unattributed, so that what is shown does not depend on which happen to be small enough.
    /// </summary>
    public bool LimitReached { get; private set; }

    /// <param name="finding">A configuration finding.</param>
    /// <param name="identify">The dependency it is evidence of, within a scope.</param>
    public void Add(ConfigurationFinding finding, Func<string, ExternalDependency> identify) =>
        Add(finding.Id, finding.WorkspaceFolder, finding.Location.FilePath, isSource: false, identify);

    /// <param name="finding">A source finding.</param>
    /// <param name="identify">The dependency it is evidence of, within a scope.</param>
    public void Add(SourceFinding finding, Func<string, ExternalDependency> identify) =>
        Add(finding.Id, finding.WorkspaceFolder, finding.Location.FilePath, isSource: true, identify);

    private void Add(string findingId, int folder, string path, bool isSource, Func<string, ExternalDependency> identify)
    {
        var file = ownership.Of(folder, path);
        var applications = ApplicationsOf(file, isSource);
        var overLimit = applications.Count > 0 && (LimitReached || applications.Count > maxLinks - _links);
        if (overLimit)
        {
            LimitReached = true;
            applications.Clear();
        }

        _links += applications.Count;
        foreach (var (application, via, library) in applications)
        {
            var dependency = Keep(identify(application.Id));
            _attributions.Add(new AttributionKey(application.Id, dependency, via, library), findingId);
        }

        if (applications.Count == 0)
        {
            var dependency = Keep(identify(file.Owner?.Id ?? $"file\0{folder}\0{path}"));
            var (reason, project) = overLimit ? ("attribution_limit", null) : WhyUnassigned(file, isSource);
            var status = reason == "library_shared" ? Shared : Unattributed;
            _unassigned.Add(new UnassignedKey(dependency, status, reason, project?.Name), findingId);
        }
    }

    /// <summary>Dependencies first, so that no record refers to one that has not been sent.</summary>
    public void SendTo(IAttributionSink sink, Action beat)
    {
        foreach (var dependency in _dependencies.Values)
        {
            beat();
            sink.Add(dependency);
        }

        foreach (var (key, findingIds) in _attributions.Records)
        {
            beat();
            sink.Add(new AttributionRecord
            {
                ApplicationId = key.ApplicationId,
                DependencyId = key.DependencyId,
                Via = key.Via,
                Library = key.Library,
                FindingIds = findingIds,
            });
        }

        foreach (var (key, findingIds) in _unassigned.Records)
        {
            beat();
            sink.Add(new Unassigned
            {
                DependencyId = key.DependencyId,
                Status = key.Status,
                Reason = key.Reason,
                Project = key.Project,
                FindingIds = findingIds,
            });
        }
    }

    private string Keep(ExternalDependency dependency)
    {
        _dependencies.TryAdd(dependency.Id, dependency);
        return dependency.Id;
    }

    /// <summary>
    /// Each application that has the file, once: as its own in preference to included, and either in
    /// preference to through a library. Only source code is passed on by a library.
    /// </summary>
    private List<(WorkspaceProject Application, string Via, string? Library)> ApplicationsOf(Ownership.Ownership file, bool isSource)
    {
        var applications = new List<(WorkspaceProject Application, string Via, string? Library)>();
        var found = new HashSet<WorkspaceProject>();
        if (file.Owner is { } owner && IsApplication(owner) && found.Add(owner))
        {
            applications.Add((owner, Own, null));
        }

        applications.AddRange(file.IncludedBy.Where(p => IsApplication(p) && found.Add(p)).Select(p => (p, Included, (string?)null)));
        if (isSource)
        {
            foreach (var library in LibrariesOf(file))
            {
                applications.AddRange(libraries.ApplicationsReaching(library).Where(found.Add).Select(p => (p, Library, (string?)library.Name)));
            }
        }

        return applications;
    }

    /// <summary>The libraries that own or include the file, by name.</summary>
    private static IEnumerable<WorkspaceProject> LibrariesOf(Ownership.Ownership file) =>
        file.IncludedBy.Append(file.Owner)
            .OfType<WorkspaceProject>()
            .Where(p => Is(p, ProjectCategory.Library))
            .Distinct()
            .OrderBy(p => p.Name, StringComparer.Ordinal)
            .ThenBy(p => p.RelativePath, StringComparer.Ordinal);

    /// <summary>The first reason that applies, and the project it is about, if it is about one.</summary>
    private (string Reason, WorkspaceProject? Project) WhyUnassigned(Ownership.Ownership file, bool isSource)
    {
        if (file.SeveralInFolder && file.IncludedBy.Count == 0)
        {
            return ("several_projects_in_folder", null);
        }

        if (file.Owner is null && file.IncludedBy.Count == 0)
        {
            return ("no_owning_project", null);
        }

        var found = LibrariesOf(file).ToList();
        var library = Is(file.Owner, ProjectCategory.Library) ? file.Owner : found.FirstOrDefault();

        // Without an owner, a project that includes the file speaks for it, unless a library does.
        IReadOnlyList<WorkspaceProject> speaking = file.Owner is { } owner ? [owner] : library is null ? file.IncludedBy : [];
        if (speaking.FirstOrDefault(p => Is(p, ProjectCategory.NeedsReview)) is { } undecided)
        {
            return ("project_needs_review", undecided);
        }

        if (speaking.FirstOrDefault(p => Is(p, ProjectCategory.Tooling)) is { } tool)
        {
            return ("tooling_project", tool);
        }

        if (!isSource)
        {
            return ("library_configuration", library);
        }

        return found.FirstOrDefault(p => libraries.DirectReferrers(p) >= 2) is { } shared
            ? ("library_shared", shared)
            : ("library_not_referenced", library);
    }

    private static bool IsApplication(WorkspaceProject project) => Is(project, ProjectCategory.Application);

    private static bool Is(WorkspaceProject? project, ProjectCategory category) => project?.Classification.Category == category;

    /// <summary>Finding ids gathered by key into records of bounded size, in the order the records began.</summary>
    private sealed class Grouped<TKey>
        where TKey : notnull
    {
        private readonly Dictionary<TKey, List<string>> _open = [];

        public List<(TKey Key, List<string> FindingIds)> Records { get; } = [];

        public void Add(TKey key, string findingId)
        {
            if (!_open.TryGetValue(key, out var findingIds) || findingIds.Count == AttributionRecord.MaxFindingIds)
            {
                _open[key] = findingIds = [];
                Records.Add((key, findingIds));
            }

            findingIds.Add(findingId);
        }
    }
}
