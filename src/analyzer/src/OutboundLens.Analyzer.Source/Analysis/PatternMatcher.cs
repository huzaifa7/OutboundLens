using Microsoft.CodeAnalysis;
using Microsoft.CodeAnalysis.CSharp;
using Microsoft.CodeAnalysis.CSharp.Syntax;
using OutboundLens.Analyzer.Source.Catalogue;

namespace OutboundLens.Analyzer.Source.Analysis;

/// <summary>A use of a catalogued pattern and the one expression that names its destination.</summary>
/// <param name="Entry">The pattern.</param>
/// <param name="Api">What evidences it, built only from catalogue names.</param>
/// <param name="Destination">The destination expression.</param>
/// <param name="IsEstablished">Whether the code says which type or namespace is meant.</param>
internal sealed record Candidate(CatalogEntry Entry, string Api, ExpressionSyntax Destination, bool IsEstablished);

/// <summary>Finds catalogued patterns in a file. Only the destination argument of a match is looked at.</summary>
internal sealed class PatternMatcher(TypeEstablisher types)
{
    public IEnumerable<Candidate> Match(FileContext file, SyntaxNode node, CancellationToken cancellationToken) => node switch
    {
        BaseObjectCreationExpressionSyntax creation => Constructions(file, creation, cancellationToken),
        InvocationExpressionSyntax invocation => Invocations(file, invocation, cancellationToken),
        AssignmentExpressionSyntax assignment when assignment.IsKind(SyntaxKind.SimpleAssignmentExpression) =>
            Assignments(file, assignment, cancellationToken),
        _ => [],
    };

    private IEnumerable<Candidate> Constructions(FileContext file, BaseObjectCreationExpressionSyntax creation, CancellationToken cancellationToken)
    {
        if (creation.ArgumentList is not { Arguments.Count: > 0 } arguments)
        {
            yield break;
        }

        var stated = creation switch
        {
            ObjectCreationExpressionSyntax explicitly => new StatedType(explicitly.Type, file),
            ImplicitObjectCreationExpressionSyntax implicitly => types.TargetTypeOf(file, implicitly, cancellationToken),
            _ => null,
        };
        if (stated is null)
        {
            yield break;
        }

        foreach (var entry in Of(PatternShape.Construction))
        {
            var match = TypeEstablisher.MatchName(stated.File, stated.Type, entry, cancellationToken);
            if (match != TypeMatch.No && Destination(file, arguments, entry, cancellationToken) is { } destination)
            {
                var api = "new " + TypeName(stated.File, stated.Type, entry);
                yield return new Candidate(entry, api, destination, match == TypeMatch.Established);
                yield break;
            }
        }
    }

    private IEnumerable<Candidate> Invocations(FileContext file, InvocationExpressionSyntax invocation, CancellationToken cancellationToken)
    {
        var (receiver, name) = invocation.Expression switch
        {
            MemberAccessExpressionSyntax access => (access.Expression, access.Name),
            MemberBindingExpressionSyntax binding when invocation.Parent is ConditionalAccessExpressionSyntax conditional =>
                (conditional.Expression, binding.Name),
            _ => default,
        };
        if (receiver is null || name is null || invocation.ArgumentList.Arguments.Count == 0)
        {
            yield break;
        }

        var member = name.Identifier.ValueText;
        foreach (var entry in PatternCatalogue.Entries.Where(e => e.Members.Contains(member, StringComparer.Ordinal)))
        {
            Candidate? candidate = entry.Shape switch
            {
                PatternShape.StaticCall => StaticCall(file, invocation, receiver, member, entry, cancellationToken),
                PatternShape.InstanceCall => InstanceCall(file, invocation, receiver, member, entry, cancellationToken),
                PatternShape.ExtensionCall => ExtensionCall(file, invocation, member, entry, cancellationToken),
                _ => null,
            };
            if (candidate is not null)
            {
                yield return candidate;
                yield break;
            }
        }
    }

    private Candidate? StaticCall(
        FileContext file,
        InvocationExpressionSyntax invocation,
        ExpressionSyntax receiver,
        string member,
        CatalogEntry entry,
        CancellationToken cancellationToken)
    {
        var match = TypeEstablisher.MatchName(file, receiver, entry, cancellationToken);
        return match != TypeMatch.No && Destination(file, invocation.ArgumentList, entry, cancellationToken) is { } destination
            ? new Candidate(entry, $"{TypeName(file, receiver, entry)}.{member}", destination, match == TypeMatch.Established)
            : null;
    }

    private Candidate? InstanceCall(
        FileContext file,
        InvocationExpressionSyntax invocation,
        ExpressionSyntax receiver,
        string member,
        CatalogEntry entry,
        CancellationToken cancellationToken)
    {
        TypeMatch match;
        if (types.TypeOf(file, receiver, cancellationToken) is { } stated)
        {
            match = TypeEstablisher.MatchName(stated.File, stated.Type, entry, cancellationToken);
        }
        else
        {
            match = entry.MatchesUnknownReceiver ? TypeMatch.Unestablished : TypeMatch.No;
        }

        return match != TypeMatch.No && Destination(file, invocation.ArgumentList, entry, cancellationToken) is { } destination
            ? new Candidate(entry, $"{entry.Types[0]}.{member}", destination, match == TypeMatch.Established)
            : null;
    }

    private Candidate? ExtensionCall(
        FileContext file,
        InvocationExpressionSyntax invocation,
        string member,
        CatalogEntry entry,
        CancellationToken cancellationToken)
    {
        // A method the repository declares itself is not the library's.
        if (TypeEstablisher.IsDeclaredInRepository(file.Model.GetSymbolInfo(invocation, cancellationToken))
            || Destination(file, invocation.ArgumentList, entry, cancellationToken) is not { } destination)
        {
            return null;
        }

        return new Candidate(entry, member, destination, TypeEstablisher.IsImported(file, entry.Namespaces));
    }

    private IEnumerable<Candidate> Assignments(FileContext file, AssignmentExpressionSyntax assignment, CancellationToken cancellationToken)
    {
        // The instance is either written before the dot or is the object being initialised.
        ExpressionSyntax? receiver;
        string member;
        switch (assignment.Left)
        {
            case MemberAccessExpressionSyntax access:
                receiver = access.Expression;
                member = access.Name.Identifier.ValueText;
                break;
            case IdentifierNameSyntax identifier
                when assignment.Parent is InitializerExpressionSyntax { Parent: BaseObjectCreationExpressionSyntax creation }:
                receiver = creation;
                member = identifier.Identifier.ValueText;
                break;
            default:
                yield break;
        }

        foreach (var entry in PatternCatalogue.Entries.Where(e => e.Members.Contains(member, StringComparer.Ordinal)))
        {
            if (entry.Shape is not (PatternShape.Assignment or PatternShape.RegistrationAssignment))
            {
                continue;
            }

            var configured = entry.RegistrationMethod is { } method && IsConfiguredBy(file, receiver, method, cancellationToken);
            if (entry.Shape == PatternShape.RegistrationAssignment)
            {
                if (configured)
                {
                    yield return new Candidate(entry, entry.RegistrationMethod!, assignment.Right, TypeEstablisher.IsImported(file, entry.Namespaces));
                    yield break;
                }

                continue;
            }

            TypeMatch match;
            var typeName = entry.Types[0];
            if (configured)
            {
                match = TypeEstablisher.IsImported(file, [.. entry.Namespaces, "Microsoft.Extensions.DependencyInjection"])
                    ? TypeMatch.Established
                    : TypeMatch.Unestablished;
            }
            else if (types.TypeOf(file, receiver, cancellationToken) is { } stated)
            {
                match = TypeEstablisher.MatchName(stated.File, stated.Type, entry, cancellationToken);
                typeName = TypeName(stated.File, stated.Type, entry);
            }
            else
            {
                // With nothing said about the instance, only an address that can stand on its own is evidence.
                match = entry.MatchesUnknownReceiver && receiver is not BaseObjectCreationExpressionSyntax
                    ? TypeMatch.Unestablished
                    : TypeMatch.No;
            }

            if (match != TypeMatch.No)
            {
                yield return new Candidate(entry, $"{typeName}.{member}", assignment.Right, match == TypeMatch.Established);
                yield break;
            }
        }
    }

    /// <summary>Whether the receiver is the parameter of a lambda passed to <paramref name="method"/>.</summary>
    private static bool IsConfiguredBy(FileContext file, ExpressionSyntax receiver, string method, CancellationToken cancellationToken)
    {
        if (file.Model.GetSymbolInfo(receiver, cancellationToken).Symbol is not IParameterSymbol parameter
            || parameter.DeclaringSyntaxReferences.FirstOrDefault()?.GetSyntax(cancellationToken) is not ParameterSyntax { Type: null } declared
            || declared.FirstAncestorOrSelf<LambdaExpressionSyntax>() is not { Parent: ArgumentSyntax { Parent.Parent: InvocationExpressionSyntax call } })
        {
            return false;
        }

        return call.Expression is MemberAccessExpressionSyntax access && access.Name.Identifier.ValueText == method;
    }

    private ExpressionSyntax? Destination(FileContext file, ArgumentListSyntax arguments, CatalogEntry entry, CancellationToken cancellationToken)
    {
        if (arguments.Arguments.Count <= entry.Argument)
        {
            return null;
        }

        var argument = arguments.Arguments[entry.Argument].Expression;
        if (entry.NonDestinationTypes.Count > 0
            && types.TypeOf(file, argument, cancellationToken) is { } stated
            && Names.Simple(stated.Type) is { } typeName
            && entry.NonDestinationTypes.Contains(typeName, StringComparer.Ordinal))
        {
            return null;
        }

        return argument;
    }

    private static IEnumerable<CatalogEntry> Of(PatternShape shape) => PatternCatalogue.Entries.Where(e => e.Shape == shape);

    /// <summary>The catalogue's name for the matched type, so that an alias in the code is never echoed.</summary>
    private static string TypeName(FileContext file, ExpressionSyntax written, CatalogEntry entry)
    {
        var name = Names.Simple(written);
        if (name is not null && file.Aliases.TryGetValue(name, out var target))
        {
            name = target[(target.LastIndexOf('.') + 1)..];
        }

        return entry.Types.FirstOrDefault(t => t == name) ?? entry.Types[0];
    }
}
