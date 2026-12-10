using System.Text;
using Microsoft.CodeAnalysis;
using Microsoft.CodeAnalysis.CSharp.Syntax;
using Microsoft.CodeAnalysis.Text;
using OutboundLens.Analyzer.Configuration;
using OutboundLens.Analyzer.Configuration.Files;
using OutboundLens.Analyzer.Core.Protocol;
using OutboundLens.Analyzer.Core.Scanning;
using OutboundLens.Analyzer.Source.Analysis;
using OutboundLens.Analyzer.Source.Findings;
using OutboundLens.Analyzer.Source.Projects;
using OutboundLens.Analyzer.Source.Selection;

namespace OutboundLens.Analyzer.Source;

/// <summary>
/// Scans production C# source for references to external systems. It only reads files: nothing from the
/// repository is built, restored, loaded or run, and a file that cannot be analysed becomes a diagnostic.
/// </summary>
public sealed class SourceScanner : ISourceScanner
{
    private const int MaxFileBytes = 5 * 1024 * 1024;


    /// <summary>Half the longest gap allowed between progress reports.</summary>
    private static readonly TimeSpan _progressInterval = TimeSpan.FromMilliseconds(250);

    private readonly TimeProvider _time;

    public SourceScanner()
        : this(TimeProvider.System)
    {
    }

    internal SourceScanner(TimeProvider time) => _time = time;

    /// <summary>The state of one scan.</summary>
    private sealed class Run(IScanSink sink, int budget, long started, CancellationToken cancellationToken)
    {
        public IScanSink Sink { get; } = sink;

        public int Budget { get; } = budget;

        public CancellationToken CancellationToken { get; } = cancellationToken;

        public int Directories { get; set; }

        public int Found { get; set; }

        public int Analysed { get; set; }

        public int Skipped { get; set; }

        public int Failed { get; set; }

        public int Findings { get; set; }

        /// <summary>Something other than a single file was left out.</summary>
        public bool Incomplete { get; set; }

        public bool LimitReached { get; set; }

        public long LastProgress { get; set; } = started;
    }

    private sealed record SourceCandidate(string FullPath, string RelativePath);

    public ScanSummary Scan(IReadOnlyList<string> workspaceFolders, IScanSink sink, int findingBudget, CancellationToken cancellationToken)
    {
        var started = _time.GetTimestamp();
        var run = new Run(sink, findingBudget, started, cancellationToken);

        for (var folder = 0; folder < workspaceFolders.Count && !run.LimitReached; folder++)
        {
            ScanFolder(workspaceFolders[folder], folder, run);
        }

        return new ScanSummary
        {
            State = run.Incomplete || run.Skipped > 0 || run.Failed > 0 ? "partial" : "complete",
            ConfigFilesFound = 0,
            SourceFilesFound = run.Found,
            FilesAnalysed = run.Analysed,
            FilesSkipped = run.Skipped,
            FilesFailed = run.Failed,
            FindingCount = 0,
            DiagnosticCount = 0,
            DurationMs = (long)_time.GetElapsedTime(started).TotalMilliseconds,
        };
    }

    private void ScanFolder(string root, int folder, Run run)
    {
        // The configuration scan of the same request has already reported a folder that cannot be read.
        if (!Directory.Exists(root))
        {
            run.Incomplete = true;
            return;
        }

        var walk = WorkspaceWalker.Walk(
            root,
            Select,
            WorkspaceWalker.IsExcludedDirectory,
            skipContents: null,
            () =>
            {
                run.Directories++;
                ReportIfDue(run);
            },
            run.CancellationToken);

        var projects = ProjectReader.Read(root, walk.Files.Select(f => f.RelativePath));
        var selected = SourceSelection.FilesToAnalyse(projects);
        var wanted = selected.SelectMany(files => files).ToHashSet(StringComparer.Ordinal);
        var trees = ParseFiles([.. walk.Files.Where(f => wanted.Contains(f.RelativePath))], folder, run);
        var findings = Analyse(projects, selected, trees, folder, run);
        Send(root, findings, run);
    }

    private static SourceCandidate? Select(FileInfo file, string relativePath) =>
        file.Extension.Equals(".cs", StringComparison.OrdinalIgnoreCase)
        || file.Extension.Equals(".csproj", StringComparison.OrdinalIgnoreCase)
        || file.Name.Equals("Directory.Build.props", StringComparison.OrdinalIgnoreCase)
            ? new SourceCandidate(file.FullName, relativePath)
            : null;

    private Dictionary<string, SyntaxTree> ParseFiles(IReadOnlyList<SourceCandidate> files, int folder, Run run)
    {
        var trees = new Dictionary<string, SyntaxTree>(StringComparer.Ordinal);
        foreach (var file in files)
        {
            run.CancellationToken.ThrowIfCancellationRequested();
            run.Found++;
            try
            {
                if (Read(file.FullPath) is not { } text)
                {
                    run.Skipped++;
                    run.Sink.Add(ScanDiagnostics.Create(ScanDiagnostics.FileTooLarge, folder, file.RelativePath));
                    continue;
                }

                var tree = NestingGuard.CanParse(text, run.CancellationToken)
                    ? CompilationBuilder.Parse(text, file.RelativePath, run.CancellationToken)
                    : null;
                if (tree is null || !NestingGuard.CanBind(tree, run.CancellationToken))
                {
                    run.Skipped++;
                    run.Sink.Add(ScanDiagnostics.SourceTooDeep(folder, file.RelativePath));
                    continue;
                }

                trees[file.RelativePath] = tree;
            }
#pragma warning disable CA1031 // Whatever is wrong with one file, the others must still be analysed.
            catch (Exception ex) when (ex is not OperationCanceledException)
#pragma warning restore CA1031
            {
                run.Failed++;
                run.Sink.Add(ScanDiagnostics.Create(ScanDiagnostics.FileUnreadable, folder, file.RelativePath));
            }

            ReportIfDue(run);
        }

        return trees;
    }

    /// <summary>Says where the first syntax error is, but not what the compiler says about it, which quotes the code.</summary>
    private static void ReportSyntaxErrors(SyntaxTree tree, int folder, Run run)
    {
        var error = tree.GetDiagnostics(run.CancellationToken)
            .Where(d => d.Severity == DiagnosticSeverity.Error)
            .OrderBy(d => d.Location.SourceSpan.Start)
            .FirstOrDefault();
        if (error is null)
        {
            return;
        }

        var start = error.Location.GetLineSpan().StartLinePosition;
        run.Incomplete = true;
        run.Sink.Add(ScanDiagnostics.Create(ScanDiagnostics.SourceSyntaxErrors, folder, tree.FilePath, start.Line + 1, start.Character + 1));
    }

    /// <summary>The file's text, or null if it is too large.</summary>
    private static SourceText? Read(string path)
    {
        using var stream = new FileStream(path, FileMode.Open, FileAccess.Read, FileShare.ReadWrite | FileShare.Delete);
        if (stream.Length > MaxFileBytes)
        {
            return null;
        }

        var content = new byte[stream.Length];
        stream.ReadExactly(content);
        return SourceText.From(content, content.Length, Encoding.UTF8);
    }

    /// <summary>
    /// Runs the patterns over every file and then looks for named literals, so that a literal any file's
    /// pattern used is not reported a second time.
    /// </summary>
    private List<SourceFinding> Analyse(
        IReadOnlyList<ProjectModel> projects,
        IReadOnlyList<IReadOnlyList<string>> selected,
        Dictionary<string, SyntaxTree> trees,
        int folder,
        Run run)
    {
        List<SyntaxTree> Parsed(IEnumerable<string> paths) =>
            [.. paths.Distinct(StringComparer.Ordinal).Where(trees.ContainsKey).Select(p => trees[p])];

        var compilations = CompilationBuilder.Build(
            [.. projects.Select(p => (p, (IReadOnlyList<SyntaxTree>)Parsed(p.Files.Concat(p.IncludedFiles))))]);

        var contexts = new Dictionary<SyntaxTree, FileContext>();
        for (var i = 0; i < projects.Count; i++)
        {
            foreach (var context in FileContext.ForProject(compilations[i], Parsed(selected[i]), projects[i].ImportedNamespaces, run.CancellationToken))
            {
                contexts[context.Tree] = context;
            }
        }

        // A file left out for what it declares still helps to resolve names used elsewhere.
        var ordered = contexts.Values
            .Where(c => !SourceSelection.IsExcludedByContent(c, run.CancellationToken))
            .OrderBy(c => c.Tree.FilePath, StringComparer.Ordinal)
            .ToList();
        run.Found -= contexts.Count - ordered.Count;
        var types = new TypeEstablisher(contexts.GetValueOrDefault);
        var values = new ValueResolver(types, contexts.GetValueOrDefault);
        var matcher = new PatternMatcher(types);

        var findings = new List<SourceFinding>();
        var used = new HashSet<(SyntaxTree, Microsoft.CodeAnalysis.Text.TextSpan)>();
        var named = new List<(NamedValue Value, FileContext File)>();
        var failed = new HashSet<SyntaxTree>();

        foreach (var file in ordered)
        {
            ReportSyntaxErrors(file.Tree, folder, run);
            ForEachNode(file, folder, run, failed, node =>
            {
                // An address the program listens on is not one it calls.
                if (IsListenCall(node, out var addresses))
                {
                    used.UnionWith(addresses
                        .SelectMany(a => values.Resolve(file, a.Expression, run.CancellationToken).Literals)
                        .Select(l => (l.SyntaxTree, l.Span)));
                }

                foreach (var candidate in matcher.Match(file, node, run.CancellationToken))
                {
                    var resolution = values.Resolve(file, candidate.Destination, run.CancellationToken);
                    used.UnionWith(resolution.Literals.Select(l => (l.SyntaxTree, l.Span)));
                    findings.AddRange(SourceFindingFactory.ForPattern(folder, candidate, resolution));
                }

                if (NamedLiteralFinder.Match(node) is { } value)
                {
                    named.Add((value, file));
                }
            });
        }

        foreach (var (value, file) in named)
        {
            run.CancellationToken.ThrowIfCancellationRequested();
            if (failed.Contains(file.Tree))
            {
                continue;
            }

            var resolution = values.Resolve(file, value.Value, run.CancellationToken);
            if (!resolution.Literals.Any(l => used.Contains((l.SyntaxTree, l.Span))))
            {
                findings.AddRange(SourceFindingFactory.ForNamedLiteral(folder, value.Name, value.Value, resolution));
            }

            ReportIfDue(run);
        }

        run.Analysed += ordered.Count - failed.Count;
        return findings;
    }

    private void ForEachNode(FileContext file, int folder, Run run, HashSet<SyntaxTree> failed, Action<SyntaxNode> visit)
    {
        try
        {
            var nodes = file.Tree.GetRoot(run.CancellationToken)
                .DescendantNodes(n => !SourceSelection.IsMarkedGenerated(n))
                .Where(n => !SourceSelection.IsMarkedGenerated(n));
            foreach (var node in nodes)
            {
                run.CancellationToken.ThrowIfCancellationRequested();
                visit(node);
            }
        }
#pragma warning disable CA1031 // Whatever is wrong with one file, the others must still be analysed.
        catch (Exception ex) when (ex is not OperationCanceledException)
#pragma warning restore CA1031
        {
            failed.Add(file.Tree);
            run.Failed++;
            run.Sink.Add(ScanDiagnostics.Create(ScanDiagnostics.FileUnreadable, folder, file.Tree.FilePath));
        }

        ReportIfDue(run);
    }

    private static bool IsListenCall(SyntaxNode node, out IReadOnlyList<ArgumentSyntax> addresses)
    {
        addresses = node is InvocationExpressionSyntax { Expression: MemberAccessExpressionSyntax access } call
            && access.Name.Identifier.ValueText is "UseUrls" or "ListenAnyIP"
                ? call.ArgumentList.Arguments
                : [];
        return addresses.Count > 0;
    }

    /// <summary>Sends a folder's findings in path, line and column order, marking the Git-ignored files.</summary>
    private static void Send(string root, List<SourceFinding> findings, Run run)
    {
        var ordered = findings
            .OrderBy(f => f.Location.FilePath, StringComparer.Ordinal)
            .ThenBy(f => f.Location.Line)
            .ThenBy(f => f.Location.Column)
            .ToList();
        var ignored = GitIgnoreProbe.IgnoredFiles(
            root,
            [.. ordered.Select(f => f.Location.FilePath).Distinct(StringComparer.Ordinal)],
            run.CancellationToken);

        foreach (var finding in ordered)
        {
            if (run.Findings == run.Budget)
            {
                run.LimitReached = true;
                run.Incomplete = true;
                run.Sink.Add(ScanDiagnostics.Create(ScanDiagnostics.ResultLimitReached));
                return;
            }

            run.Sink.Add(finding with { IsGitIgnored = ignored.Contains(finding.Location.FilePath) });
            run.Findings++;
        }
    }

    private void ReportIfDue(Run run)
    {
        if (_time.GetElapsedTime(run.LastProgress) < _progressInterval)
        {
            return;
        }

        run.LastProgress = _time.GetTimestamp();
        run.Sink.Report(new ScanProgress
        {
            DirectoriesVisited = run.Directories,
            FilesAnalysed = run.Analysed,
            FindingsSoFar = run.Findings,
        });
    }
}
