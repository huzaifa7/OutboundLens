using Microsoft.CodeAnalysis;
using Microsoft.CodeAnalysis.CSharp;
using Microsoft.CodeAnalysis.CSharp.Syntax;

namespace OutboundLens.Analyzer.Source.Analysis;

/// <summary>Reading names out of syntax.</summary>
internal static class Names
{
    /// <summary>
    /// The identifiers of a dotted name, without <c>global::</c> or type arguments; null if the expression is
    /// not a name.
    /// </summary>
    public static List<string>? Parts(ExpressionSyntax expression)
    {
        var parts = new List<string>();
        var current = expression;
        while (true)
        {
            switch (current)
            {
                case NullableTypeSyntax nullable:
                    current = nullable.ElementType;
                    break;
                case QualifiedNameSyntax qualified:
                    parts.Add(qualified.Right.Identifier.ValueText);
                    current = qualified.Left;
                    break;
                case MemberAccessExpressionSyntax access when access.IsKind(SyntaxKind.SimpleMemberAccessExpression):
                    parts.Add(access.Name.Identifier.ValueText);
                    current = access.Expression;
                    break;
                case AliasQualifiedNameSyntax aliased:
                    parts.Add(aliased.Name.Identifier.ValueText);
                    if (!aliased.Alias.Identifier.IsKind(SyntaxKind.GlobalKeyword))
                    {
                        parts.Add(aliased.Alias.Identifier.ValueText);
                    }

                    parts.Reverse();
                    return parts;
                case SimpleNameSyntax simple:
                    parts.Add(simple.Identifier.ValueText);
                    parts.Reverse();
                    return parts;
                default:
                    return null;
            }
        }
    }

    /// <summary>The last identifier of a name, or null.</summary>
    public static string? Simple(ExpressionSyntax expression) => Parts(expression) is { } parts ? parts[^1] : null;
}
