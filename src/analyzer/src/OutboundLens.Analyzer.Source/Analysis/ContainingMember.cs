using Microsoft.CodeAnalysis;
using Microsoft.CodeAnalysis.CSharp.Syntax;

namespace OutboundLens.Analyzer.Source.Analysis;

/// <summary>The class and method a node is written in, each only where the code has one.</summary>
/// <param name="Type">The type names from the outermost in, joined by dots.</param>
/// <param name="Member">The nearest named method, constructor, property or local function.</param>
internal sealed record ContainingMember(string? Type, string? Member)
{
    public static ContainingMember Of(SyntaxNode node)
    {
        string? member = null;
        var memberDecided = false;
        var types = new List<string>();
        var child = node;
        foreach (var ancestor in node.Ancestors())
        {
            if (!memberDecided)
            {
                (memberDecided, member) = ancestor switch
                {
                    LocalFunctionStatementSyntax function => (true, function.Identifier.ValueText),
                    MethodDeclarationSyntax method => (true, method.Identifier.ValueText),
                    ConstructorDeclarationSyntax constructor => (true, constructor.Identifier.ValueText),

                    // A property's initialiser belongs to no method.
                    PropertyDeclarationSyntax property => (true, child is EqualsValueClauseSyntax ? null : property.Identifier.ValueText),
                    BaseTypeDeclarationSyntax => (true, null),
                    _ => (false, (string?)null),
                };
            }

            if (ancestor is BaseTypeDeclarationSyntax type)
            {
                types.Add(type.Identifier.ValueText);
            }

            child = ancestor;
        }

        types.Reverse();
        return new ContainingMember(types.Count == 0 ? null : string.Join('.', types), member);
    }
}
