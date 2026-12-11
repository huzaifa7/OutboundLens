using OutboundLens.Analyzer.Attribution.Classification;
using OutboundLens.Analyzer.Attribution.Dependencies;
using OutboundLens.Analyzer.Attribution.Ownership;
using OutboundLens.Analyzer.Core.Protocol;
using OutboundLens.Analyzer.Core.Scanning;

namespace OutboundLens.Analyzer.Attribution;

/// <summary>
/// Decides who has each finding (attribution rules sections 5 to 7), then which dependency it is evidence of.
/// Everything is kept in the order of its first finding.
/// </summary>
internal sealed class Relationships(FileOwnership ownership, LibraryReach libraries, int maxLinks)
{
    private const string Own = "own";

    private const string Included = "included";

    private const string Library = "library";

    private const string Unattributed = "unattributed";

    private const string Shared = "shared";

    private sealed record AttributionKey(string ApplicationId, string DependencyId, string Via, string? Library, bool MatchedBySettingName);

    private sealed record UnassignedKey(string DependencyId, string Status, string Reason, string? Project);

    private sealed record Found(
        Candidate Candidate,
        int Folder,
        string Path,
        Ownership.Ownership File,
        List<(WorkspaceProject Application, string Via, string? Library)> Applications)
    {
        public bool OverLimit { get; set; }

        /// <summary>The scope of a finding that no application has: its project, or else its file.</summary>
        public string OwnScope => File.Owner?.Id ?? $"file\0{Folder}\0{Path}";
    }

    private readonly List<Found> _findings = [];

    private readonly Grouped<AttributionKey> _attributions = new();

    private readonly Grouped<UnassignedKey> _unassigned = new();

    private IReadOnlyList<ExternalDependency> _dependencies = [];

    /// <summary>
    /// A finding did not fit within the limit. It and every later one that an application has are listed as
    /// unattributed, so that what is shown does not depend on which happen to be small enough.
    /// </summary>
    public bool LimitReached { get; private set; }

    public void Add(ConfigurationFinding finding) => Add(Candidate.Of(finding), finding.WorkspaceFolder, finding.Location.FilePath);

    public void Add(SourceFinding finding) => Add(Candidate.Of(finding), finding.WorkspaceFolder, finding.Location.FilePath);

    private void Add(Candidate candidate, int folder, string path)
    {
        var file = ownership.Of(folder, path);
        _findings.Add(new Found(candidate, folder, path, file, ApplicationsOf(file, candidate.IsSource)));
    }

    /// <summary>
    /// Matches code to settings, applies the limit, then groups what is left. Call once, after every finding
    /// has been added.
    /// </summary>
    public void Arrange(Action beat)
    {
        var linked = Linked();
        var matches = SettingMatcher.Match(Uses(beat), linked.Contains).ToDictionary(m => m.Reference);
        ApplyLimit(matches, beat);

        var uses = Uses(beat);
        var remaining = uses.ToHashSet();

        // A matched reference is evidence with its declarations, not a dependency of its own.
        linked = Linked();
        var kept = uses.Where(use => linked.Contains(use) && matches.ContainsKey(use))
            .Select(use => matches[use])
            .Where(m => m.Declarations.All(remaining.Contains))
            .ToList();
        var matched = kept.Select(m => m.Reference).ToHashSet();
        var grouping = DependencyGrouper.Group([.. uses.Where(use => !matched.Contains(use))], kept);
        _dependencies = grouping.Dependencies;

        foreach (var found in _findings)
        {
            beat();
            foreach (var (application, via, library) in found.Applications)
            {
                var use = new Use(found.Candidate, application.Id);
                foreach (var dependency in grouping.Of[use])
                {
                    var key = new AttributionKey(application.Id, dependency, via, library, matched.Contains(use));
                    _attributions.Add(key, found.Candidate.FindingId);
                }
            }

            if (found.Applications.Count == 0)
            {
                var (reason, project) = found.OverLimit ? ("attribution_limit", null) : WhyUnassigned(found.File, found.Candidate.IsSource);
                var status = reason == "library_shared" ? Shared : Unattributed;
                foreach (var dependency in grouping.Of[new Use(found.Candidate, found.OwnScope)])
                {
                    _unassigned.Add(new UnassignedKey(dependency, status, reason, project?.Name), found.Candidate.FindingId);
                }
            }
        }
    }

    /// <summary>The uses that are an application's own: one for each link between a finding and an application.</summary>
    private HashSet<Use> Linked() =>
        [.. _findings.SelectMany(f => f.Applications.Select(a => new Use(f.Candidate, a.Application.Id)))];

    /// <summary>Every finding once for each application that has it, or once for itself if none does.</summary>
    private List<Use> Uses(Action beat)
    {
        var uses = new List<Use>();
        foreach (var found in _findings)
        {
            beat();
            if (found.Applications.Count == 0)
            {
                uses.Add(new Use(found.Candidate, found.OwnScope));
            }

            uses.AddRange(found.Applications.Select(a => new Use(found.Candidate, a.Application.Id)));
        }

        return uses;
    }

    /// <summary>
    /// A finding gets all its links or none. A reference matched to several dependencies has a link to each.
    /// </summary>
    private void ApplyLimit(Dictionary<Use, Match> matches, Action beat)
    {
        var links = 0;
        foreach (var found in _findings.Where(f => f.Applications.Count > 0))
        {
            beat();
            var needed = found.Applications.Sum(a => matches.TryGetValue(new Use(found.Candidate, a.Application.Id), out var match)
                ? match.Declarations.Select(DependencyGrouper.KeyOf).Distinct(StringComparer.Ordinal).Count()
                : 1);
            if (LimitReached || needed > maxLinks - links)
            {
                LimitReached = true;
                found.OverLimit = true;
                found.Applications.Clear();
                continue;
            }

            links += needed;
        }
    }

    /// <summary>Dependencies first, so that no record refers to one that has not been sent.</summary>
    public void SendTo(IAttributionSink sink, Action beat)
    {
        foreach (var dependency in _dependencies)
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
                MatchedBySettingName = key.MatchedBySettingName,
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
