using System.Text;
using Microsoft.CodeAnalysis;
using Microsoft.CodeAnalysis.CSharp;
using Microsoft.CodeAnalysis.CSharp.Syntax;
using OutboundLens.Analyzer.Configuration.Recognition;
using OutboundLens.Analyzer.Core.Protocol;

namespace OutboundLens.Analyzer.Source.Analysis;

/// <summary>What the code says a destination is.</summary>
/// <param name="Text">
/// The literal text, with <see cref="ValueResolver.Hole"/> for each variable part; null if no part of it is
/// stated. It is raw source content and must only leave the analyzer through the finding factory.
/// </param>
/// <param name="Reference">Where the (first) variable part comes from; null if there is none.</param>
/// <param name="DeclaredAt">Where the literal is written, if the destination only names it.</param>
/// <param name="Literals">Every literal that went into the text.</param>
/// <param name="Names">The names of the declarations followed, which can show that a value is secret.</param>
internal sealed record Resolution(
    string? Text,
    SourceReference? Reference,
    SyntaxNode? DeclaredAt,
    IReadOnlyList<SyntaxNode> Literals,
    IReadOnlyList<string> Names);

/// <summary>
/// Follows a destination as far as the code states it unambiguously (FR-011, research R5): literals,
/// constants, readonly fields set only where declared and locals assigned once. Nothing is traced through
/// methods, parameters, properties or other fields, and nothing outside the source is read.
/// </summary>
internal sealed class ValueResolver(TypeEstablisher types, Func<SyntaxTree, FileContext?> contextOf)
{
    /// <summary>Stands for a variable part. It has the form of a Feature 1 placeholder, which never shows a name.</summary>
    public const string Hole = "<v>";

    private const int MaxDepth = 16;

    private const int MaxTextLength = 16 * 1024;

    private const string ConfigurationKey = "configuration_key";

    private readonly Dictionary<(SyntaxTree, int), bool> _reassigned = [];

    private readonly Dictionary<(SyntaxTree, int), Section> _sections = [];

    private sealed class State(CancellationToken cancellationToken)
    {
        public CancellationToken CancellationToken { get; } = cancellationToken;

        public List<SyntaxNode> Literals { get; } = [];

        public List<string> Names { get; } = [];
    }

    private sealed record Value(string? Text, SourceReference? Reference, SyntaxNode? DeclaredAt = null);

    /// <summary>What a configuration object holds: all of the configuration, or a section of it.</summary>
    /// <param name="IsSection">Whether it was taken from a part of the configuration, or may have been.</param>
    /// <param name="Path">The keys leading to it, empty at the root; null if they cannot be established.</param>
    private sealed record Section(bool IsSection, string? Path);

    private static readonly Section _root = new(false, string.Empty);

    private static readonly Section _unknownSection = new(true, null);

    private static readonly SourceReference _expression = new() { Type = "expression" };

    public Resolution Resolve(FileContext file, ExpressionSyntax expression, CancellationToken cancellationToken)
    {
        var state = new State(cancellationToken);
        var value = Evaluate(file, expression, state, 0);
        return new Resolution(value.Text, value.Reference, value.DeclaredAt, state.Literals, state.Names);
    }

    private static Value Unknown(SourceReference? reference = null) => new(null, reference ?? _expression);

    /// <summary>Removes parentheses, casts and the null-forgiving operator.</summary>
    public static ExpressionSyntax Unwrap(ExpressionSyntax expression)
    {
        while (true)
        {
            switch (expression)
            {
                case ParenthesizedExpressionSyntax parenthesized:
                    expression = parenthesized.Expression;
                    break;
                case CastExpressionSyntax cast:
                    expression = cast.Expression;
                    break;
                case PostfixUnaryExpressionSyntax postfix when postfix.IsKind(SyntaxKind.SuppressNullableWarningExpression):
                    expression = postfix.Operand;
                    break;
                default:
                    return expression;
            }
        }
    }

    /// <summary>The argument of <c>new Uri(…)</c> or a target-typed <c>new(…)</c>, which the destination is looked for in.</summary>
    public static ExpressionSyntax? UriArgument(ExpressionSyntax expression) => expression switch
    {
        ObjectCreationExpressionSyntax { ArgumentList.Arguments.Count: > 0 } creation when Names.Simple(creation.Type) == "Uri" =>
            creation.ArgumentList.Arguments[0].Expression,
        ImplicitObjectCreationExpressionSyntax { ArgumentList.Arguments.Count: > 0 } creation =>
            creation.ArgumentList.Arguments[0].Expression,
        _ => null,
    };

    private Value Evaluate(FileContext file, ExpressionSyntax expression, State state, int depth)
    {
        state.CancellationToken.ThrowIfCancellationRequested();
        if (depth > MaxDepth)
        {
            return Unknown();
        }

        expression = Unwrap(expression);
        if (UriArgument(expression) is { } address)
        {
            return Evaluate(file, address, state, depth + 1);
        }

        switch (expression)
        {
            case LiteralExpressionSyntax literal when literal.IsKind(SyntaxKind.StringLiteralExpression):
                state.Literals.Add(literal);
                return new Value(literal.Token.ValueText, null);

            case InterpolatedStringExpressionSyntax interpolated:
                state.Literals.Add(interpolated);
                return Join(file, [.. interpolated.Contents], state, depth);

            case BinaryExpressionSyntax binary when binary.IsKind(SyntaxKind.AddExpression):
                return Join(file, Operands(binary), state, depth);

            case BinaryExpressionSyntax binary when binary.IsKind(SyntaxKind.CoalesceExpression):
                return Unknown(Origin(file, binary.Left, state));

            case IdentifierNameSyntax or MemberAccessExpressionSyntax:
                if (Follow(file, expression, state, depth) is { } followed)
                {
                    return followed;
                }

                break;
        }

        return Unknown(Origin(file, expression, state));
    }

    /// <summary>The operands of a chain of <c>+</c>, left to right, without recursing down the chain.</summary>
    private static List<SyntaxNode> Operands(BinaryExpressionSyntax add)
    {
        var operands = new List<SyntaxNode>();
        var pending = new Stack<ExpressionSyntax>();
        pending.Push(add);
        while (pending.TryPop(out var current))
        {
            if (current is BinaryExpressionSyntax binary && binary.IsKind(SyntaxKind.AddExpression))
            {
                pending.Push(binary.Right);
                pending.Push(binary.Left);
            }
            else
            {
                operands.Add(current);
            }
        }

        return operands;
    }

    /// <summary>Puts a concatenation or interpolation together, with a hole for each part not stated.</summary>
    private Value Join(FileContext file, List<SyntaxNode> parts, State state, int depth)
    {
        var text = new StringBuilder();
        var stated = false;
        SourceReference? reference = null;
        foreach (var part in parts)
        {
            Value value;
            switch (part)
            {
                case InterpolatedStringTextSyntax literal:
                    value = new Value(literal.TextToken.ValueText, null);
                    break;
                case InterpolationSyntax interpolation:
                    value = Evaluate(file, interpolation.Expression, state, depth + 1);
                    if (interpolation.FormatClause is not null || interpolation.AlignmentClause is not null)
                    {
                        value = Unknown(value.Reference);
                    }

                    break;
                default:
                    value = Evaluate(file, (ExpressionSyntax)part, state, depth + 1);
                    break;
            }

            if (value.Text is null)
            {
                reference ??= value.Reference;
                text.Append(Hole);
            }
            else
            {
                stated |= value.Text.Length > 0;
                reference ??= value.Reference;
                text.Append(value.Text);
            }

            if (text.Length > MaxTextLength)
            {
                return Unknown(reference);
            }
        }

        return stated || reference is null ? new Value(text.ToString(), reference) : Unknown(reference);
    }

    /// <summary>The value a name stands for, or null if it is not one that may be followed.</summary>
    private Value? Follow(FileContext file, ExpressionSyntax name, State state, int depth)
    {
        var symbol = file.Model.GetSymbolInfo(name, state.CancellationToken).Symbol;
        var constant = file.Model.GetConstantValue(name, state.CancellationToken);

        var followable = symbol switch
        {
            IFieldSymbol field => field.IsConst || field.IsReadOnly,
            ILocalSymbol => true,
            _ => false,
        };

        if (followable
            && symbol!.DeclaringSyntaxReferences.FirstOrDefault() is { } reference
            && reference.GetSyntax(state.CancellationToken) is VariableDeclaratorSyntax { Initializer.Value: { } initializer } declarator
            && contextOf(reference.SyntaxTree) is { } declaringFile)
        {
            var isConstant = symbol is IFieldSymbol { IsConst: true } or ILocalSymbol { IsConst: true };
            if (!isConstant && IsAssignedAgain(symbol, declarator, state.CancellationToken))
            {
                return null;
            }

            state.Names.Add(symbol.Name);
            var value = Evaluate(declaringFile, initializer, state, depth + 1);
            return value with { DeclaredAt = value.Text is null ? null : value.DeclaredAt ?? initializer };
        }

        return constant is { HasValue: true, Value: string text } ? new Value(text, null) : null;
    }

    /// <summary>Whether the local or readonly field is ever given a value anywhere but its declaration.</summary>
    private bool IsAssignedAgain(ISymbol symbol, VariableDeclaratorSyntax declarator, CancellationToken cancellationToken)
    {
        var key = (declarator.SyntaxTree, declarator.SpanStart);
        if (_reassigned.TryGetValue(key, out var known))
        {
            return known;
        }

        // A field can be assigned in any part of its type; a local only inside the member that declares it.
        IEnumerable<SyntaxNode> scopes = symbol is IFieldSymbol field
            ? field.ContainingType.DeclaringSyntaxReferences.Select(r => r.GetSyntax(cancellationToken))
            : [(SyntaxNode?)declarator.Ancestors().FirstOrDefault(a => a is MemberDeclarationSyntax and not GlobalStatementSyntax)
                ?? declarator.SyntaxTree.GetRoot(cancellationToken)];

        var assigned = scopes.Any(scope => contextOf(scope.SyntaxTree) is not { } file
            || scope.DescendantNodes().SelectMany(Targets).Any(target => IsSame(file, target, declarator, symbol.Name, cancellationToken)));
        _reassigned[key] = assigned;
        return assigned;
    }

    /// <summary>The expressions a node writes to.</summary>
    private static IEnumerable<ExpressionSyntax> Targets(SyntaxNode node) => node switch
    {
        AssignmentExpressionSyntax { Left: TupleExpressionSyntax tuple } => tuple.DescendantNodes().OfType<ExpressionSyntax>(),
        AssignmentExpressionSyntax assignment when assignment.Parent is not InitializerExpressionSyntax => [assignment.Left],
        ArgumentSyntax argument when argument.RefKindKeyword.Kind() is SyntaxKind.RefKeyword or SyntaxKind.OutKeyword => [argument.Expression],
        RefExpressionSyntax reference => [reference.Expression],
        _ => [],
    };

    private static bool IsSame(
        FileContext file,
        ExpressionSyntax target,
        SyntaxNode declaration,
        string name,
        CancellationToken cancellationToken)
    {
        // The member of "this.Name" counts, although "this" makes the whole thing no dotted name.
        var written = target is MemberAccessExpressionSyntax access ? access.Name.Identifier.ValueText : Names.Simple(target);
        if (written != name)
        {
            return false;
        }

        var info = file.Model.GetSymbolInfo(target, cancellationToken);
        return (info.Symbol is { } symbol ? [symbol] : info.CandidateSymbols.AsEnumerable())
            .SelectMany(s => s.DeclaringSyntaxReferences)
            .Any(r => r.SyntaxTree == declaration.SyntaxTree && r.Span == declaration.Span);
    }

    /// <summary>The configuration key or environment variable an expression reads, if it plainly reads one (FR-012).</summary>
    private SourceReference Origin(FileContext file, ExpressionSyntax expression, State state)
    {
        expression = Unwrap(expression);
        switch (expression)
        {
            case BinaryExpressionSyntax binary when binary.IsKind(SyntaxKind.CoalesceExpression):
                return Origin(file, binary.Left, state);

            case ElementAccessExpressionSyntax { ArgumentList.Arguments: [var argument] } element
                when IsConfiguration(file, element.Expression, state.CancellationToken):
                return Key(SectionOf(file, element.Expression, state.CancellationToken), Constant(file, argument.Expression, state));

            case MemberAccessExpressionSyntax { Name.Identifier.ValueText: "Value" } value
                when SectionCall(Unwrap(value.Expression)) is not null:
                return Origin(file, value.Expression, state);

            case MemberAccessExpressionSyntax { Name.Identifier.ValueText: "Value" } value
                when IsConfiguration(file, value.Expression, state.CancellationToken)
                    && SectionOf(file, value.Expression, state.CancellationToken) is { IsSection: true } held:
                return new SourceReference { Type = ConfigurationKey, Name = Allowed(held.Path) };

            case InvocationExpressionSyntax { Expression: MemberAccessExpressionSyntax member, ArgumentList.Arguments: [var first, ..] }:
                var method = member.Name.Identifier.ValueText;
                if (method == "GetEnvironmentVariable" && Names.Simple(member.Expression) == "Environment")
                {
                    return new SourceReference { Type = "environment_variable", Name = Allowed(Constant(file, first.Expression, state)) };
                }

                if (method == "GetConnectionString")
                {
                    var source = SectionOf(file, member.Expression, state.CancellationToken);
                    return Key(source with { Path = Combine(source.Path, "ConnectionStrings") }, Constant(file, first.Expression, state));
                }

                if (method is "GetValue" or "GetSection" or "GetRequiredSection"
                    && IsConfiguration(file, member.Expression, state.CancellationToken))
                {
                    return Key(SectionOf(file, member.Expression, state.CancellationToken), Constant(file, first.Expression, state));
                }

                break;
        }

        return _expression;
    }

    /// <summary>A configuration key by its whole path, or without a name if any part of the path is unknown.</summary>
    private static SourceReference Key(Section section, string? key) =>
        new() { Type = ConfigurationKey, Name = Allowed(Combine(section.Path, key)) };

    private static string? Combine(string? path, string? key) =>
        path is null || key is null ? null : path.Length == 0 ? key : $"{path}:{key}";

    private static string? Allowed(string? name) => name is null ? null : ReferenceDetector.Allowed(name);

    /// <summary>The parts of <c>x.GetSection("…")</c>, if that is what the expression is.</summary>
    private static (ExpressionSyntax Of, ExpressionSyntax Key)? SectionCall(ExpressionSyntax expression) =>
        expression is InvocationExpressionSyntax
        {
            Expression: MemberAccessExpressionSyntax { Name.Identifier.ValueText: "GetSection" or "GetRequiredSection" } member,
            ArgumentList.Arguments: [var argument],
        }
            ? (member.Expression, argument.Expression)
            : null;

    /// <summary>Which part of the configuration the receiver holds (classification rules section 9).</summary>
    private Section SectionOf(FileContext file, ExpressionSyntax receiver, CancellationToken cancellationToken, int depth = 0)
    {
        cancellationToken.ThrowIfCancellationRequested();
        if (depth > MaxDepth)
        {
            return _unknownSection;
        }

        receiver = Unwrap(receiver);
        if (SectionCall(receiver) is { } call)
        {
            var source = SectionOf(file, call.Of, cancellationToken, depth + 1);
            var key = file.Model.GetConstantValue(call.Key, cancellationToken) is { HasValue: true, Value: string text } ? text : null;
            return new Section(true, Combine(source.Path, key));
        }

        // The old API names its connection strings apart from its other settings.
        if (receiver is MemberAccessExpressionSyntax { Name.Identifier.ValueText: "ConnectionStrings" } strings
            && Names.Simple(strings.Expression) is "ConfigurationManager" or "WebConfigurationManager")
        {
            return new Section(false, "ConnectionStrings");
        }

        if (receiver is IdentifierNameSyntax or MemberAccessExpressionSyntax)
        {
            var symbol = file.Model.GetSymbolInfo(receiver, cancellationToken).Symbol;
            if (symbol is ILocalSymbol or IFieldSymbol or IParameterSymbol or IPropertySymbol
                && symbol.DeclaringSyntaxReferences.FirstOrDefault() is { } reference)
            {
                return Declared(symbol, reference.GetSyntax(cancellationToken), depth, cancellationToken);
            }

            return IsSectionType(types.TypeOf(file, receiver, cancellationToken)?.Type) ? _unknownSection : _root;
        }

        return receiver is ElementAccessExpressionSyntax ? _unknownSection : _root;
    }

    /// <summary>
    /// What a declared name holds. A section is followed only from a local or readonly field that is assigned
    /// it once, where declared. Anything declared as the whole configuration, and never given a section, is
    /// taken to be the root.
    /// </summary>
    private Section Declared(ISymbol symbol, SyntaxNode declaration, int depth, CancellationToken cancellationToken)
    {
        var key = (declaration.SyntaxTree, declaration.SpanStart);
        if (_sections.TryGetValue(key, out var known))
        {
            return known;
        }

        // Until it is decided, a name that is defined in terms of itself has no path.
        _sections[key] = _unknownSection;
        return _sections[key] = Decide(symbol, declaration, depth, cancellationToken);
    }

    private Section Decide(ISymbol symbol, SyntaxNode declaration, int depth, CancellationToken cancellationToken)
    {
        if (contextOf(declaration.SyntaxTree) is not { } file)
        {
            return _unknownSection;
        }

        var initial = declaration switch
        {
            VariableDeclaratorSyntax variable => variable.Initializer?.Value,
            PropertyDeclarationSyntax property => property.Initializer?.Value ?? property.ExpressionBody?.Expression,
            _ => null,
        };
        var source = initial is null ? null : SectionOf(file, initial, cancellationToken, depth + 1);
        if (source is { IsSection: true })
        {
            return declaration is VariableDeclaratorSyntax declarator
                && symbol is ILocalSymbol or IFieldSymbol { IsReadOnly: true }
                && !IsAssignedAgain(symbol, declarator, cancellationToken)
                    ? source
                    : _unknownSection;
        }

        var type = declaration switch
        {
            VariableDeclaratorSyntax { Parent: VariableDeclarationSyntax variable } => variable.Type,
            ParameterSyntax parameter => parameter.Type,
            PropertyDeclarationSyntax property => property.Type,
            _ => null,
        };
        return IsSectionType(type) || IsAssignedASection(symbol, declaration, depth, cancellationToken)
            ? _unknownSection
            : source ?? _root;
    }

    private static bool IsSectionType(TypeSyntax? type) =>
        type is not null
        && Names.Simple(type is NullableTypeSyntax nullable ? nullable.ElementType : type) == "IConfigurationSection";

    private bool IsAssignedASection(ISymbol symbol, SyntaxNode declaration, int depth, CancellationToken cancellationToken)
    {
        // A member can be assigned in any part of its type; anything else only inside what declares it.
        IEnumerable<SyntaxNode> scopes = symbol is IFieldSymbol or IPropertySymbol
            ? symbol.ContainingType.DeclaringSyntaxReferences.Select(r => r.GetSyntax(cancellationToken))
            : [(SyntaxNode?)declaration.Ancestors().FirstOrDefault(a => a is MemberDeclarationSyntax and not GlobalStatementSyntax)
                ?? declaration.SyntaxTree.GetRoot(cancellationToken)];

        return scopes.Any(scope => contextOf(scope.SyntaxTree) is { } file
            && scope.DescendantNodes().OfType<AssignmentExpressionSyntax>().Any(a =>
                a.Parent is not InitializerExpressionSyntax
                && IsSame(file, a.Left, declaration, symbol.Name, cancellationToken)
                && SectionOf(file, a.Right, cancellationToken, depth + 1).IsSection));
    }

    private static string? Constant(FileContext file, ExpressionSyntax expression, State state) =>
        file.Model.GetConstantValue(expression, state.CancellationToken) is { HasValue: true, Value: string text } ? text : null;

    /// <summary>
    /// Whether the receiver reads configuration, judged by its name or stated type, or by being a section taken
    /// from something that does.
    /// </summary>
    private bool IsConfiguration(FileContext file, ExpressionSyntax receiver, CancellationToken cancellationToken, int depth = 0)
    {
        receiver = Unwrap(receiver);
        while (SectionCall(receiver) is { } call)
        {
            receiver = Unwrap(call.Of);
        }

        if (Names.Parts(receiver) is { } parts
            && parts.Any(p => p.Contains("config", StringComparison.OrdinalIgnoreCase) || p == "AppSettings"))
        {
            return true;
        }

        if (types.TypeOf(file, receiver, cancellationToken) is { } stated
            && Names.Simple(stated.Type) is "IConfiguration" or "IConfigurationRoot" or "IConfigurationSection" or "ConfigurationManager")
        {
            return true;
        }

        return depth < MaxDepth
            && receiver is IdentifierNameSyntax or MemberAccessExpressionSyntax
            && file.Model.GetSymbolInfo(receiver, cancellationToken).Symbol is ILocalSymbol or IFieldSymbol
            && file.Model.GetSymbolInfo(receiver, cancellationToken).Symbol!.DeclaringSyntaxReferences.FirstOrDefault() is { } reference
            && reference.GetSyntax(cancellationToken) is VariableDeclaratorSyntax { Initializer.Value: { } initial }
            && SectionCall(Unwrap(initial)) is { } taken
            && contextOf(reference.SyntaxTree) is { } declaring
            && IsConfiguration(declaring, taken.Of, cancellationToken, depth + 1);
    }
}
