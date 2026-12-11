using System.Text;
using System.Text.RegularExpressions;

namespace OutboundLens.Analyzer.Attribution.Ownership;

/// <summary>A file the walk found: its workspace folder and path within it.</summary>
internal readonly record struct WorkspaceFile(int Folder, string RelativePath);

/// <summary>
/// Matches the paths a project writes, literal or with <c>*</c>, <c>?</c> and <c>**</c>, against the files
/// the walk found (research R12). The disk is never searched, so a pattern can reach nothing the scan would
/// not read.
/// </summary>
internal sealed class IncludeMatcher
{
    private const int MaxPatternLength = 1024;

    private const int MaxWildcards = 32;

    private static readonly StringComparison _comparison =
        OperatingSystem.IsWindows() ? StringComparison.OrdinalIgnoreCase : StringComparison.Ordinal;

    private readonly Dictionary<string, WorkspaceFile> _files = new(StringComparer.FromComparison(_comparison));

    /// <param name="roots">The workspace folders.</param>
    /// <param name="files">The files of each folder, relative to it.</param>
    public IncludeMatcher(IReadOnlyList<string> roots, IReadOnlyList<IReadOnlyList<string>> files)
    {
        for (var folder = 0; folder < roots.Count; folder++)
        {
            var root = Normalise(Path.GetFullPath(roots[folder])).TrimEnd('/');
            foreach (var path in files[folder])
            {
                // Where one workspace folder is inside another, the first one listed has the file.
                _files.TryAdd($"{root}/{path}", new WorkspaceFile(folder, path));
            }
        }
    }

    /// <summary>The files a pattern written in a project of this directory names.</summary>
    public IEnumerable<WorkspaceFile> Match(string projectDirectory, string pattern)
    {
        if (Resolve(projectDirectory, pattern) is not { } full)
        {
            return [];
        }

        var wildcard = full.AsSpan().IndexOfAny('*', '?');
        if (wildcard < 0)
        {
            return _files.TryGetValue(full, out var file) ? [file] : [];
        }

        if (full.AsSpan().Count('*') + full.AsSpan().Count('?') > MaxWildcards)
        {
            return [];
        }

        var literal = full[..wildcard];
        var regex = ToRegex(full);
        return _files.Where(f => f.Key.StartsWith(literal, _comparison) && regex.IsMatch(f.Key)).Select(f => f.Value);
    }

    private static string Normalise(string path) => path.Replace('\\', '/');

    /// <summary>The pattern as an absolute path, or null if it is not a plain relative one.</summary>
    private static string? Resolve(string projectDirectory, string pattern)
    {
        var relative = Normalise(pattern);
        if (relative.Length is 0 or > MaxPatternLength || relative[0] == '/' || relative.Contains(':', StringComparison.Ordinal))
        {
            return null;
        }

        var segments = new List<string>(Normalise(Path.GetFullPath(projectDirectory)).TrimEnd('/').Split('/'));
        foreach (var segment in relative.Split('/'))
        {
            if (segment is "" or ".")
            {
                continue;
            }

            if (segment != "..")
            {
                segments.Add(segment);
                continue;
            }

            // Going up from the file system root, or from a wildcard, names nothing in particular.
            if (segments.Count <= 1 || segments[^1].AsSpan().IndexOfAny('*', '?') >= 0)
            {
                return null;
            }

            segments.RemoveAt(segments.Count - 1);
        }

        return string.Join('/', segments);
    }

    /// <summary>Matching takes time in proportion to the path's length, whatever the pattern.</summary>
    private static Regex ToRegex(string pattern)
    {
        var regex = new StringBuilder("^");
        for (var i = 0; i < pattern.Length; i++)
        {
            if (string.CompareOrdinal(pattern, i, "**/", 0, 3) == 0)
            {
                regex.Append("(?:[^/]*/)*");
                i += 2;
            }
            else if (string.CompareOrdinal(pattern, i, "**", 0, 2) == 0)
            {
                regex.Append(".*");
                i++;
            }
            else
            {
                regex.Append(pattern[i] switch
                {
                    '*' => "[^/]*",
                    '?' => "[^/]",
                    var c => Regex.Escape(c.ToString()),
                });
            }
        }

        var options = RegexOptions.NonBacktracking | RegexOptions.CultureInvariant;
        if (_comparison == StringComparison.OrdinalIgnoreCase)
        {
            options |= RegexOptions.IgnoreCase;
        }

        return new Regex(regex.Append("\\z").ToString(), options);
    }
}
