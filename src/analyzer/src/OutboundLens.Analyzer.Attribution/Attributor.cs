using OutboundLens.Analyzer.Attribution.Classification;
using OutboundLens.Analyzer.Attribution.Ownership;
using OutboundLens.Analyzer.Attribution.Projects;
using OutboundLens.Analyzer.Configuration;
using OutboundLens.Analyzer.Configuration.Files;
using OutboundLens.Analyzer.Core.Protocol;
using OutboundLens.Analyzer.Core.Scanning;

namespace OutboundLens.Analyzer.Attribution;

/// <summary>
/// Identifies the applications of the workspace and attributes findings to them. Project files are read as
/// XML: nothing from the repository is built, restored, evaluated or run.
/// </summary>
public sealed class Attributor : IAttributor
{
    /// <summary>Half the longest gap allowed between progress reports.</summary>
    private static readonly TimeSpan _progressInterval = TimeSpan.FromMilliseconds(250);

    private readonly TimeProvider _time;

    /// <summary>The most links between applications and findings that a scan reports (spec FR-010a).</summary>
    internal int MaxLinks { get; init; } = 100_000;

    public Attributor()
        : this(TimeProvider.System)
    {
    }

    internal Attributor(TimeProvider time) => _time = time;

    /// <summary>Keeps the host told that work goes on, and stops it when asked.</summary>
    private sealed class Pulse(TimeProvider time, IAttributionSink sink, CancellationToken cancellationToken)
    {
        private long _last = time.GetTimestamp();

        public void Beat()
        {
            cancellationToken.ThrowIfCancellationRequested();
            if (time.GetElapsedTime(_last) < _progressInterval)
            {
                return;
            }

            _last = time.GetTimestamp();
            sink.Heartbeat();
        }
    }

    public bool Attribute(IReadOnlyList<string> workspaceFolders, ScannedFindings findings, IAttributionSink sink, CancellationToken cancellationToken)
    {
        var pulse = new Pulse(_time, sink, cancellationToken);
        var files = new List<IReadOnlyList<string>>(workspaceFolders.Count);
        var projects = new List<WorkspaceProject>();
        for (var folder = 0; folder < workspaceFolders.Count; folder++)
        {
            files.Add(ListFiles(workspaceFolders[folder], pulse, cancellationToken));
            projects.AddRange(ReadProjects(workspaceFolders[folder], folder, files[folder], pulse));
        }

        foreach (var project in projects.Where(p => p.Classification.Category == ProjectCategory.Application))
        {
            sink.Add(new Application
            {
                Id = project.Id,
                Name = project.Name,
                Kind = project.Classification.Kind!,
                WorkspaceFolder = project.Folder,
                ProjectPath = project.RelativePath,
                Rule = project.Classification.Rule,
            });
        }

        foreach (var project in projects.Where(p => p.Classification.Category == ProjectCategory.NeedsReview))
        {
            sink.Add(new ReviewProject
            {
                Id = project.Id,
                Name = project.Name,
                WorkspaceFolder = project.Folder,
                ProjectPath = project.RelativePath,
                Reason = project.Classification.ReviewReason!,
            });
        }

        // A project that cannot be read at all means something may be missing from the results.
        var unreadable = projects.Where(p => !p.Facts.IsReadable).ToList();
        foreach (var project in unreadable)
        {
            sink.Add(ScanDiagnostics.Create(ScanDiagnostics.ProjectUnreadable, project.Folder, project.RelativePath));
        }

        var matcher = new IncludeMatcher(workspaceFolders, files);
        var ownership = new FileOwnership(workspaceFolders, files, matcher, projects, pulse.Beat);
        var libraries = new LibraryReach(workspaceFolders, matcher, projects, pulse.Beat);
        foreach (var project in libraries.WithMissingReferences)
        {
            sink.Add(ScanDiagnostics.Create(ScanDiagnostics.ProjectReferenceMissing, project.Folder, project.RelativePath));
        }

        var relationships = new Relationships(ownership, libraries, MaxLinks);
        foreach (var finding in findings.Configuration)
        {
            pulse.Beat();
            relationships.Add(finding, scope => DependencyIdentity.Of(finding, scope));
        }

        foreach (var finding in findings.Source)
        {
            pulse.Beat();
            relationships.Add(finding, scope => DependencyIdentity.Of(finding, scope));
        }

        if (relationships.LimitReached)
        {
            sink.Add(ScanDiagnostics.Create(ScanDiagnostics.AttributionLimitReached));
        }

        relationships.SendTo(sink, pulse.Beat);
        return unreadable.Count == 0 && !relationships.LimitReached;
    }

    /// <summary>Every file of a folder that a scan may read, in path order.</summary>
    private static IReadOnlyList<string> ListFiles(string root, Pulse pulse, CancellationToken cancellationToken)
    {
        // The scans of the same request have already reported a folder that cannot be read.
        if (!Directory.Exists(root))
        {
            return [];
        }

        return WorkspaceWalker.Walk(
            root,
            (_, relativePath) => relativePath,
            WorkspaceWalker.IsExcludedDirectory,
            skipContents: null,
            pulse.Beat,
            cancellationToken).Files;
    }

    /// <summary>The folder's C# projects, in path order.</summary>
    private static List<WorkspaceProject> ReadProjects(string root, int folder, IReadOnlyList<string> files, Pulse pulse)
    {
        var projects = new List<WorkspaceProject>();
        foreach (var path in files.Where(f => f.EndsWith(".csproj", StringComparison.OrdinalIgnoreCase)))
        {
            pulse.Beat();
            var facts = ProjectFactsReader.Read(root, path);
            projects.Add(new WorkspaceProject(folder, path, facts, Classifier.Classify(facts)));
        }

        return projects;
    }
}
