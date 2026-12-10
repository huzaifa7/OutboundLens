using Microsoft.CodeAnalysis;
using Microsoft.CodeAnalysis.CSharp;
using Microsoft.CodeAnalysis.CSharp.Syntax;

namespace OutboundLens.Analyzer.Source.Analysis;

/// <summary>A literal given to a name.</summary>
internal sealed record NamedValue(string Name, ExpressionSyntax Value);

/// <summary>
/// Finds literals assigned to a constant, field, property, variable or parameter default (FR-009). Whether
/// the name and the value make a finding is the factory's decision; the scanner drops those a pattern used.
/// </summary>
internal static class NamedLiteralFinder
{
    public static NamedValue? Match(SyntaxNode node)
    {
        var (name, value) = node switch
        {
            VariableDeclaratorSyntax { Initializer.Value: { } initial } variable => (variable.Identifier.ValueText, initial),
            PropertyDeclarationSyntax { Initializer.Value: { } initial } property => (property.Identifier.ValueText, initial),
            PropertyDeclarationSyntax { ExpressionBody.Expression: { } body } property => (property.Identifier.ValueText, body),
            ParameterSyntax { Default.Value: { } fallback } parameter => (parameter.Identifier.ValueText, fallback),
            AssignmentExpressionSyntax assignment when assignment.IsKind(SyntaxKind.SimpleAssignmentExpression) =>
                (NameOf(assignment.Left), assignment.Right),
            _ => default,
        };

        return name is not null && value is not null && IsWrittenHere(value) ? new NamedValue(name, value) : null;
    }

    private static string? NameOf(ExpressionSyntax target) => target switch
    {
        IdentifierNameSyntax identifier => identifier.Identifier.ValueText,
        MemberAccessExpressionSyntax access => access.Name.Identifier.ValueText,
        _ => null,
    };

    /// <summary>Whether the expression is itself a literal, or is built from one, perhaps inside <c>new Uri(…)</c>.</summary>
    private static bool IsWrittenHere(ExpressionSyntax expression)
    {
        expression = ValueResolver.Unwrap(expression);
        if (ValueResolver.UriArgument(expression) is { } address)
        {
            expression = ValueResolver.Unwrap(address);
        }

        while (expression is BinaryExpressionSyntax binary && binary.IsKind(SyntaxKind.AddExpression))
        {
            if (IsLiteral(binary.Right))
            {
                return true;
            }

            expression = binary.Left;
        }

        return IsLiteral(expression);
    }

    private static bool IsLiteral(ExpressionSyntax expression) =>
        expression is InterpolatedStringExpressionSyntax
        || (expression is LiteralExpressionSyntax literal && literal.IsKind(SyntaxKind.StringLiteralExpression));
}
