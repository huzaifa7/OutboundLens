using Microsoft.CodeAnalysis;
using Microsoft.CodeAnalysis.CSharp.Syntax;
using OutboundLens.Analyzer.Source.Catalogue;

namespace OutboundLens.Analyzer.Source.Analysis;

/// <summary>How surely a name in the code means a catalogued type.</summary>
internal enum TypeMatch
{
    /// <summary>It means something else.</summary>
    No,

    /// <summary>The name matches but the code does not say which namespace.</summary>
    Unestablished,

    /// <summary>The code names the catalogued namespace.</summary>
    Established,
}

/// <summary>A type as the code states it, with the file whose usings apply to it.</summary>
internal sealed record StatedType(TypeSyntax Type, FileContext File);

/// <summary>Decides which type the code means (research R3), without any package being present.</summary>
internal sealed class TypeEstablisher(Func<SyntaxTree, FileContext?> contextOf)
{
    /// <summary>Whether a name, written as a type or as the target of a static call, means the entry's type.</summary>
    public static TypeMatch MatchName(FileContext file, ExpressionSyntax name, CatalogEntry entry, CancellationToken cancellationToken)
    {
        if (Names.Parts(name) is not { } parts || IsDeclaredInRepository(file.Model.GetSymbolInfo(name, cancellationToken)))
        {
            return TypeMatch.No;
        }

        if (file.Aliases.TryGetValue(parts[0], out var target))
        {
            parts = [.. target.Split('.'), .. parts.Skip(1)];
        }

        if (!entry.Types.Contains(parts[^1], StringComparer.Ordinal))
        {
            return TypeMatch.No;
        }

        if (parts.Count > 1)
        {
            var qualifier = string.Join('.', parts.Take(parts.Count - 1));
            return entry.Namespaces.Contains(qualifier, StringComparer.Ordinal) ? TypeMatch.Established : TypeMatch.No;
        }

        return IsImported(file, entry.Namespaces) ? TypeMatch.Established : TypeMatch.Unestablished;
    }

    public static bool IsImported(FileContext file, IEnumerable<string> namespaces) => namespaces.Any(file.Imports.Contains);

    /// <summary>Whether the name is bound to something the scanned code declares itself.</summary>
    public static bool IsDeclaredInRepository(SymbolInfo info) =>
        (info.Symbol is { } symbol ? [symbol] : info.CandidateSymbols.AsEnumerable())
            .Any(s => s is INamedTypeSymbol or IMethodSymbol && s.Kind != SymbolKind.ErrorType && !s.DeclaringSyntaxReferences.IsEmpty);

    /// <summary>The type the code states for a value, or null if it does not say.</summary>
    public StatedType? TypeOf(FileContext file, ExpressionSyntax expression, CancellationToken cancellationToken)
    {
        switch (expression)
        {
            case ObjectCreationExpressionSyntax creation:
                return new StatedType(creation.Type, file);
            case ImplicitObjectCreationExpressionSyntax creation:
                return TargetTypeOf(file, creation, cancellationToken);
        }

        var symbol = file.Model.GetSymbolInfo(expression, cancellationToken).Symbol;
        if (symbol is not (ILocalSymbol or IParameterSymbol or IFieldSymbol or IPropertySymbol)
            || symbol.DeclaringSyntaxReferences.FirstOrDefault() is not { } reference
            || contextOf(reference.SyntaxTree) is not { } declaringFile)
        {
            return null;
        }

        return reference.GetSyntax(cancellationToken) switch
        {
            VariableDeclaratorSyntax { Parent: VariableDeclarationSyntax declaration } declarator =>
                !declaration.Type.IsVar ? new StatedType(declaration.Type, declaringFile)
                : declarator.Initializer?.Value is ObjectCreationExpressionSyntax creation ? new StatedType(creation.Type, declaringFile)
                : null,
            ParameterSyntax { Type: { } type } => new StatedType(type, declaringFile),
            PropertyDeclarationSyntax property => new StatedType(property.Type, declaringFile),
            SingleVariableDesignationSyntax { Parent: DeclarationPatternSyntax pattern } => new StatedType(pattern.Type, declaringFile),
            SingleVariableDesignationSyntax { Parent: DeclarationExpressionSyntax { Type.IsVar: false } declaration } =>
                new StatedType(declaration.Type, declaringFile),
            _ => null,
        };
    }

    /// <summary>The type of <c>new(…)</c>, taken from what it is assigned or returned to.</summary>
    public StatedType? TargetTypeOf(FileContext file, ImplicitObjectCreationExpressionSyntax creation, CancellationToken cancellationToken)
    {
        switch (creation.Parent)
        {
            case EqualsValueClauseSyntax { Parent: VariableDeclaratorSyntax { Parent: VariableDeclarationSyntax declaration } }:
                return declaration.Type.IsVar ? null : new StatedType(declaration.Type, file);
            case EqualsValueClauseSyntax { Parent: PropertyDeclarationSyntax property }:
                return new StatedType(property.Type, file);
            case AssignmentExpressionSyntax assignment when assignment.Right == creation && assignment.Left is not ImplicitObjectCreationExpressionSyntax:
                return TypeOf(file, assignment.Left, cancellationToken);
            case ArrowExpressionClauseSyntax { Parent: MethodDeclarationSyntax method }:
                return new StatedType(method.ReturnType, file);
            case ArrowExpressionClauseSyntax { Parent: PropertyDeclarationSyntax property }:
                return new StatedType(property.Type, file);
            case ReturnStatementSyntax statement:
                return statement.Ancestors().OfType<MethodDeclarationSyntax>().FirstOrDefault() is { } enclosing
                    ? new StatedType(enclosing.ReturnType, file)
                    : null;
            default:
                return null;
        }
    }
}
