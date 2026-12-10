using Microsoft.CodeAnalysis;
using Microsoft.CodeAnalysis.CSharp;
using Microsoft.CodeAnalysis.Text;
using OutboundLens.Analyzer.Source.Projects;

namespace OutboundLens.Analyzer.Source.Analysis;

/// <summary>
/// Builds one compilation per project from the repository's own source (research R2). The core library is
/// the only metadata reference, so results do not depend on which packages are restored, and nothing from
/// the repository is loaded or run.
/// </summary>
internal static class CompilationBuilder
{
    private static readonly CSharpParseOptions _parseOptions = new(LanguageVersion.Preview, DocumentationMode.None);

    private static readonly CSharpCompilationOptions _compilationOptions = new(OutputKind.DynamicallyLinkedLibrary);

    private static readonly MetadataReference _coreLibrary = MetadataReference.CreateFromFile(typeof(object).Assembly.Location);

    /// <summary>Parses a file with no preprocessor symbols defined.</summary>
    public static SyntaxTree Parse(string text, string path, CancellationToken cancellationToken) =>
        Parse(SourceText.From(text), path, cancellationToken);

    /// <inheritdoc cref="Parse(string, string, CancellationToken)"/>
    public static SyntaxTree Parse(SourceText text, string path, CancellationToken cancellationToken) =>
        CSharpSyntaxTree.ParseText(text, _parseOptions, path, cancellationToken);

    /// <summary>The compilations, in the order of <paramref name="projects"/>. A reference that would close a cycle is left out.</summary>
    public static IReadOnlyList<CSharpCompilation> Build(IReadOnlyList<(ProjectModel Project, IReadOnlyList<SyntaxTree> Trees)> projects)
    {
        var byPath = new Dictionary<string, int>(StringComparer.Ordinal);
        for (var i = 0; i < projects.Count; i++)
        {
            if (projects[i].Project.ProjectPath is { } path)
            {
                byPath[path] = i;
            }
        }

        var built = new CSharpCompilation?[projects.Count];
        var started = new bool[projects.Count];
        for (var root = 0; root < projects.Count; root++)
        {
            // Depth first with an explicit stack: a long chain of references must not exhaust the real one.
            var pending = new Stack<int>();
            pending.Push(root);
            while (pending.TryPeek(out var current))
            {
                if (built[current] is not null)
                {
                    pending.Pop();
                    continue;
                }

                var referenced = projects[current].Project.References
                    .Where(byPath.ContainsKey)
                    .Select(r => byPath[r])
                    .ToList();
                if (!started[current])
                {
                    started[current] = true;
                    var unbuilt = referenced.Where(r => !started[r]).ToList();
                    if (unbuilt.Count > 0)
                    {
                        unbuilt.ForEach(pending.Push);
                        continue;
                    }
                }

                pending.Pop();
                var references = referenced
                    .Select(r => built[r])
                    .OfType<CSharpCompilation>()
                    .Select(c => c.ToMetadataReference());
                built[current] = CSharpCompilation.Create(
                    $"project{current}",
                    projects[current].Trees,
                    [_coreLibrary, .. references],
                    _compilationOptions);
            }
        }

        return built!;
    }
}
