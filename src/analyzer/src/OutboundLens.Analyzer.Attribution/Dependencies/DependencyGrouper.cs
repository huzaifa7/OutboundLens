using System.Security.Cryptography;
using System.Text;
using OutboundLens.Analyzer.Core.Protocol;

namespace OutboundLens.Analyzer.Attribution.Dependencies;

/// <summary>
/// A finding as one scope has it: an application, or where no application has it, its project or file.
/// </summary>
internal sealed record Use(Candidate Candidate, string Scope);

/// <summary>A source reference that is evidence with the declarations of the setting it reads.</summary>
internal sealed record Match(Use Reference, IReadOnlyList<Use> Declarations);

/// <summary>The dependencies, in the order of their first finding, and which each use is evidence of.</summary>
internal sealed record Grouping(IReadOnlyList<ExternalDependency> Dependencies, IReadOnlyDictionary<Use, IReadOnlyList<string>> Of);

/// <summary>
/// Which findings are evidence of one dependency, and what identifies it (classification rules sections 4
/// and 6). A resolved destination is the same dependency wherever it is found. A name is only a name, so it
/// is the same only within a scope. What shows neither is told apart by its place.
/// </summary>
internal static class DependencyGrouper
{
    private const string Unresolved = "unresolved";

    private const string Confirmed = "confirmed";

    private const string Inferred = "inferred";

    private enum Kind
    {
        Destination,
        Name,
        Place,
    }

    /// <summary>An identity without its category.</summary>
    /// <param name="Kind">What it is identified by.</param>
    /// <param name="Head">The parts of its identifier that come before the category.</param>
    /// <param name="Tail">The parts that come after it.</param>
    private sealed record Key(Kind Kind, string[] Head, string[] Tail)
    {
        public string Text => string.Join('\0', Head.Concat(Tail));
    }

    /// <summary>The identity of a use apart from its category: two uses with the same one differ only in category.</summary>
    public static string KeyOf(Use use) => Identify(use).Text;

    public static Grouping Group(IReadOnlyList<Use> uses, IReadOnlyList<Match> matches)
    {
        var keys = new Dictionary<Use, Key>();
        var shown = new Dictionary<string, HashSet<string>>(StringComparer.Ordinal);
        var matched = new Dictionary<string, HashSet<string>>(StringComparer.Ordinal);

        foreach (var use in uses)
        {
            var key = keys[use] = Identify(use);
            Note(shown, key.Text, use.Candidate.Category);
        }

        // A reference matched to a declaration is evidence of what the declaration is.
        foreach (var (reference, declarations) in matches)
        {
            foreach (var declaration in declarations)
            {
                Note(shown, keys[declaration].Text, reference.Candidate.Category);
                Note(matched, keys[declaration].Text, reference.Candidate.Category);
            }
        }

        var dependencies = new OrderedDictionary<string, ExternalDependency>(StringComparer.Ordinal);
        var of = new Dictionary<Use, IReadOnlyList<string>>();
        foreach (var use in uses)
        {
            var key = keys[use];
            // A place holds what cannot be told apart, so only code that reads it can say what it is.
            var evidence = key.Kind == Kind.Place ? matched : shown;
            var category = Settle(use.Candidate.Category, evidence.GetValueOrDefault(key.Text));
            var id = Hash([.. key.Head, category, .. key.Tail]);
            var status = use.Candidate.Status;
            if (!dependencies.TryGetValue(id, out var dependency))
            {
                dependencies[id] = new ExternalDependency { Id = id, Category = category, Status = status };
            }
            else if (dependency.Status == Inferred && status == Confirmed)
            {
                dependencies[id] = dependency with { Status = Confirmed };
            }

            of[use] = [id];
        }

        var named = dependencies.Keys.ToDictionary(id => id, _ => new HashSet<string>(StringComparer.Ordinal), StringComparer.Ordinal);
        foreach (var use in uses)
        {
            named[of[use][0]].UnionWith(use.Candidate.Names);
        }

        foreach (var (reference, declarations) in matches)
        {
            of[reference] = [.. declarations.Select(d => of[d][0]).Distinct(StringComparer.Ordinal)];
            foreach (var id in of[reference])
            {
                named[id].UnionWith(reference.Candidate.Names);
            }
        }

        return new Grouping([.. dependencies.Values.Select(d => d with { Product = Products.Agreed(named[d.Id]) })], of);
    }

    private static void Note(Dictionary<string, HashSet<string>> shown, string key, string category)
    {
        if (category == Classification.Unclassified)
        {
            return;
        }

        if (!shown.TryGetValue(key, out var categories))
        {
            shown[key] = categories = new HashSet<string>(StringComparer.Ordinal);
        }

        categories.Add(category);
    }

    /// <summary>
    /// A specific category wins over none. Where the evidence shows two, each keeps its own and nothing is
    /// guessed (spec FR-004).
    /// </summary>
    private static string Settle(string own, HashSet<string>? shown) =>
        own == Classification.Unclassified && shown is { Count: 1 } ? shown.First() : own;

    private static Key Identify(Use use)
    {
        var finding = use.Candidate;
        var unresolved = finding.Status == Unresolved;
        if (unresolved && finding.References.Count > 0 && finding.References.All(r => !string.IsNullOrEmpty(r.Name)))
        {
            var names = finding.References.Select(r => $"{r.Type}\0{r.Name}").Distinct().Order(StringComparer.Ordinal);
            return new Key(Kind.Name, [Unresolved], [use.Scope, .. names]);
        }

        if (!unresolved && finding.Destination is { } destination)
        {
            return new Key(Kind.Destination, ["dependency"], [destination.Protocol, destination.Host, destination.Port, destination.Resource]);
        }

        return new Key(Kind.Place, ["place", finding.Status], [unresolved ? use.Scope : string.Empty, .. finding.Place]);
    }

    private static string Hash(string[] parts) =>
        Convert.ToHexStringLower(SHA256.HashData(Encoding.UTF8.GetBytes(string.Join('\0', parts))).AsSpan(0, 16));
}
