namespace OutboundLens.Analyzer.Attribution.Dependencies;

/// <summary>
/// Matches code that reads a setting by name to the declarations of that setting that the same application has
/// (classification rules section 5). Only key names are compared; no value is read or worked out.
/// </summary>
internal static class SettingMatcher
{
    private const string AppSettings = "appSettings/";

    private const string ConnectionStrings = "connectionStrings/";

    /// <param name="uses">Every finding with its scope, whether or not an application has it.</param>
    /// <param name="hasApplication">Whether a use is one by an application, which alone can be matched.</param>
    /// <returns>The references that match, with their declarations, in the order of the references.</returns>
    public static IReadOnlyList<Match> Match(IReadOnlyList<Use> uses, Func<Use, bool> hasApplication)
    {
        var declarations = new Dictionary<(string Scope, string Name), List<Use>>(new SettingComparer());
        var references = new List<Use>();
        var shown = new Dictionary<string, HashSet<string>>(StringComparer.Ordinal);

        foreach (var use in uses)
        {
            Note(shown, DependencyGrouper.KeyOf(use), use.Candidate.Category);
            if (!hasApplication(use))
            {
                continue;
            }

            if (use.Candidate.ReadsSetting is not null)
            {
                references.Add(use);
            }
            else if (!use.Candidate.IsSource && use.Candidate.KeyPath is { } path)
            {
                var key = (use.Scope, SettingName(path));
                if (!declarations.TryGetValue(key, out var found))
                {
                    declarations[key] = found = [];
                }

                found.Add(use);
            }
        }

        List<Use> Declared(Use reference) =>
            declarations.GetValueOrDefault((reference.Scope, reference.Candidate.ReadsSetting!)) ?? [];

        // What code reads a setting as, in any application, is evidence of what the setting holds.
        foreach (var reference in references)
        {
            foreach (var declaration in Declared(reference))
            {
                Note(shown, DependencyGrouper.KeyOf(declaration), reference.Candidate.Category);
            }
        }

        var matches = new List<Match>();
        foreach (var reference in references)
        {
            var category = reference.Candidate.Category;
            var kept = Declared(reference)
                .Where(d => d.Candidate.Category == Classification.Unclassified
                    ? !shown.TryGetValue(DependencyGrouper.KeyOf(d), out var categories) || categories.All(c => c == category)
                    : d.Candidate.Category == category)
                .ToList();
            if (kept.Count > 0)
            {
                matches.Add(new Match(reference, kept));
            }
        }

        return matches;
    }

    /// <summary>The name code would read a declaration by. XML writes two sections in a way of its own.</summary>
    private static string SettingName(string keyPath)
    {
        if (keyPath.StartsWith(AppSettings, StringComparison.OrdinalIgnoreCase))
        {
            return keyPath[AppSettings.Length..];
        }

        return keyPath.StartsWith(ConnectionStrings, StringComparison.OrdinalIgnoreCase)
            ? $"ConnectionStrings:{keyPath[ConnectionStrings.Length..]}"
            : keyPath;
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

    /// <summary>Setting names are compared ignoring case, as .NET configuration does.</summary>
    private sealed class SettingComparer : IEqualityComparer<(string Scope, string Name)>
    {
        public bool Equals((string Scope, string Name) x, (string Scope, string Name) y) =>
            x.Scope == y.Scope && x.Name.Equals(y.Name, StringComparison.OrdinalIgnoreCase);

        public int GetHashCode((string Scope, string Name) value) =>
            HashCode.Combine(value.Scope, StringComparer.OrdinalIgnoreCase.GetHashCode(value.Name));
    }
}
