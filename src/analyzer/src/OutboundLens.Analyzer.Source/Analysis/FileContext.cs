using Microsoft.CodeAnalysis;
using Microsoft.CodeAnalysis.CSharp;
using Microsoft.CodeAnalysis.CSharp.Syntax;

namespace OutboundLens.Analyzer.Source.Analysis;

/// <summary>One source file with what is needed to understand the names in it.</summary>
internal sealed class FileContext
{
    private SemanticModel? _model;

    private FileContext(SyntaxTree tree, CSharpCompilation compilation, HashSet<string> imports, Dictionary<string, string> aliases)
    {
        Tree = tree;
        Compilation = compilation;
        Imports = imports;
        Aliases = aliases;
    }

    public SyntaxTree Tree { get; }

    private CSharpCompilation Compilation { get; }

    public SemanticModel Model => _model ??= Compilation.GetSemanticModel(Tree);

    /// <summary>The namespaces the file imports: its own usings, global usings and the project's.</summary>
    public IReadOnlySet<string> Imports { get; }

    /// <summary>Using aliases, mapped to the full name they stand for.</summary>
    public IReadOnlyDictionary<string, string> Aliases { get; }

    /// <summary>The contexts of the files a project owns.</summary>
    public static IEnumerable<FileContext> ForProject(
        CSharpCompilation compilation,
        IEnumerable<SyntaxTree> ownedTrees,
        IEnumerable<string> projectImports,
        CancellationToken cancellationToken)
    {
        var shared = new HashSet<string>(projectImports, StringComparer.Ordinal);
        var sharedAliases = new Dictionary<string, string>(StringComparer.Ordinal);
        foreach (var tree in compilation.SyntaxTrees)
        {
            if (tree.GetRoot(cancellationToken) is CompilationUnitSyntax unit)
            {
                Collect(unit.Usings.Where(u => !u.GlobalKeyword.IsKind(SyntaxKind.None)), shared, sharedAliases);
            }
        }

        foreach (var tree in ownedTrees)
        {
            var imports = new HashSet<string>(shared, StringComparer.Ordinal);
            var aliases = new Dictionary<string, string>(sharedAliases, StringComparer.Ordinal);
            var usings = tree.GetRoot(cancellationToken)
                .DescendantNodes(n => n is CompilationUnitSyntax or BaseNamespaceDeclarationSyntax)
                .OfType<UsingDirectiveSyntax>();
            Collect(usings, imports, aliases);
            yield return new FileContext(tree, compilation, imports, aliases);
        }
    }

    private static void Collect(IEnumerable<UsingDirectiveSyntax> usings, HashSet<string> imports, Dictionary<string, string> aliases)
    {
        foreach (var directive in usings)
        {
            if (!directive.StaticKeyword.IsKind(SyntaxKind.None)
                || directive.NamespaceOrType is not { } named
                || Names.Parts(named) is not { } parts)
            {
                continue;
            }

            if (directive.Alias is { } alias)
            {
                aliases[alias.Name.Identifier.ValueText] = string.Join('.', parts);
            }
            else
            {
                imports.Add(string.Join('.', parts));
            }
        }
    }
}
