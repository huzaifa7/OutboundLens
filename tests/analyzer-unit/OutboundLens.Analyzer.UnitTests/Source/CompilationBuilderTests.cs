using Microsoft.CodeAnalysis;
using Microsoft.CodeAnalysis.CSharp;
using Microsoft.CodeAnalysis.CSharp.Syntax;
using OutboundLens.Analyzer.Source.Analysis;
using OutboundLens.Analyzer.Source.Projects;

namespace OutboundLens.Analyzer.UnitTests.Source;

/// <summary>Source-only compilations (specs/003-source-code-discovery/research.md R2).</summary>
public sealed class CompilationBuilderTests
{
    private static ProjectModel Project(string path, params string[] references) =>
        new() { ProjectPath = path, Files = [], References = references };

    private static SyntaxTree Tree(string code) => CompilationBuilder.Parse(code, "Code.cs", CancellationToken.None);

    private static IReadOnlyList<CSharpCompilation> Build(params (ProjectModel Project, string Code)[] projects) =>
        CompilationBuilder.Build([.. projects.Select(p => (p.Project, (IReadOnlyList<SyntaxTree>)[Tree(p.Code)]))]);

    private static object? ConstantOf(CSharpCompilation compilation, string expression)
    {
        var tree = compilation.SyntaxTrees[0];
        var node = tree.GetRoot(TestContext.Current.CancellationToken).DescendantNodes().OfType<ExpressionSyntax>().First(e => e.ToString() == expression);
        return compilation.GetSemanticModel(tree).GetConstantValue(node, TestContext.Current.CancellationToken).Value;
    }

    [Fact]
    public void The_only_metadata_reference_is_the_core_library()
    {
        var compilation = Assert.Single(Build((Project("A.csproj"), "class A { }")));

        var reference = Assert.Single(compilation.References);
        Assert.Equal(typeof(object).Assembly.Location, Assert.IsAssignableFrom<PortableExecutableReference>(reference).FilePath);
    }

    [Fact]
    public void A_constant_from_a_referenced_project_resolves()
    {
        var compilations = Build(
            (Project("Api.csproj", "Lib.csproj"), "class A { string U = Endpoints.Orders; }"),
            (Project("Lib.csproj"), "public static class Endpoints { public const string Orders = \"https://orders.invalid\"; }"));

        Assert.Equal("https://orders.invalid", ConstantOf(compilations[0], "Endpoints.Orders"));
    }

    [Fact]
    public void A_constant_from_an_unreferenced_project_does_not_resolve()
    {
        var compilations = Build(
            (Project("Api.csproj"), "class A { string U = Endpoints.Orders; }"),
            (Project("Lib.csproj"), "public static class Endpoints { public const string Orders = \"x\"; }"));

        Assert.Null(ConstantOf(compilations[0], "Endpoints.Orders"));
    }

    [Fact]
    public void A_reference_cycle_is_ignored()
    {
        var compilations = Build(
            (Project("A.csproj", "B.csproj"), "class A { }"),
            (Project("B.csproj", "A.csproj", "B.csproj", "Gone.csproj"), "class B { }"));

        Assert.Equal(2, compilations.Count);
    }

    [Fact]
    public void No_preprocessor_symbols_are_defined()
    {
        var tree = Tree("""
            #if DEBUG
            class Skipped { }
            #else
            class Analysed { }
            #endif
            """);

        Assert.Equal(["Analysed"], tree.GetRoot(TestContext.Current.CancellationToken).DescendantNodes().OfType<ClassDeclarationSyntax>().Select(c => c.Identifier.Text));
    }
}
