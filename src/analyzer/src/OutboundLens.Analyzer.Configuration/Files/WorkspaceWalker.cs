using System.Text.RegularExpressions;

namespace OutboundLens.Analyzer.Configuration.Files;

/// <summary>The files a walk kept, how many directories it listed and which it could not.</summary>
internal sealed record DirectoryWalk<T>(IReadOnlyList<T> Files, int DirectoriesVisited, IReadOnlyList<string> UnreadableDirectories);

/// <summary>
/// Finds configuration files under a workspace folder (discovery rules sections 1 and 2). Excluded
/// directories are never entered, directory links are never followed, and a file link is read only if its
/// target is inside the folder.
/// </summary>
internal static partial class WorkspaceWalker
{
    /// <summary>The longest relative path a finding can carry (source-location.schema.json).</summary>
    private const int MaxRelativePathLength = 1024;

    private const int MaxVariantLength = 200;

    private static readonly HashSet<string> _excludedDirectories = new(StringComparer.OrdinalIgnoreCase)
    {
        "bin", "obj", "publish", "artifacts", "TestResults", "node_modules", "packages", "vendor", ".git", ".vs", ".vscode", ".idea",
    };

    private static readonly string[] _generatedNameMarkers = [".g.", ".generated."];

    /// <summary>Read by the documentation check.</summary>
    internal static IReadOnlyCollection<string> ExcludedDirectoryNames => _excludedDirectories;

    /// <summary>Read by the documentation check.</summary>
    internal static IReadOnlyList<string> GeneratedNameMarkers => _generatedNameMarkers;

    [GeneratedRegex("^appsettings(\\.(?<variant>.+))?\\.json\\z", RegexOptions.IgnoreCase | RegexOptions.CultureInvariant)]
    private static partial Regex SettingsFileName();

    [GeneratedRegex("^(web|app)(\\.(?<variant>.+))?\\.config\\z", RegexOptions.IgnoreCase | RegexOptions.CultureInvariant)]
    private static partial Regex NamedXmlFileName();

    public static WalkResult Walk(string root, Action? onDirectory = null, CancellationToken cancellationToken = default)
    {
        var walk = Walk(
            root,
            Match,
            IsExcludedDirectory,
            entries => entries.OfType<FileInfo>().Any(file => TestProjectDetector.IsTestProject(file, root)),
            onDirectory,
            cancellationToken);
        return new WalkResult(walk.Files, walk.DirectoriesVisited, walk.UnreadableDirectories);
    }

    /// <summary>Build output, packages, third-party code and tool folders, which no scan enters.</summary>
    public static bool IsExcludedDirectory(DirectoryInfo directory) => _excludedDirectories.Contains(directory.Name);

    /// <summary>
    /// Walks a workspace folder with the link and path rules every scan shares.
    /// </summary>
    /// <param name="root">The workspace folder.</param>
    /// <param name="match">What to keep for a file, given its relative path; null to leave the file out.</param>
    /// <param name="excludeDirectory">Whether never to enter a directory.</param>
    /// <param name="skipContents">Whether, having listed a directory, to ignore everything in and under it.</param>
    /// <param name="onDirectory">Called for each directory listed.</param>
    /// <param name="cancellationToken">Stops the walk.</param>
    /// <returns>The files in ordinal order of relative path.</returns>
    public static DirectoryWalk<T> Walk<T>(
        string root,
        Func<FileInfo, string, T?> match,
        Func<DirectoryInfo, bool> excludeDirectory,
        Func<FileSystemInfo[], bool>? skipContents,
        Action? onDirectory,
        CancellationToken cancellationToken)
        where T : class
    {
        var fullRoot = Path.TrimEndingDirectorySeparator(Path.GetFullPath(root));
        var files = new List<(string RelativePath, T File)>();
        var unreadable = new List<string>();
        var visited = 0;
        var pending = new Stack<(DirectoryInfo Directory, string Prefix)>();
        pending.Push((new DirectoryInfo(fullRoot), string.Empty));

        while (pending.TryPop(out var current))
        {
            cancellationToken.ThrowIfCancellationRequested();
            FileSystemInfo[] entries;
            try
            {
                entries = current.Directory.GetFileSystemInfos();
            }
            catch (Exception ex) when (ex is IOException or UnauthorizedAccessException)
            {
                unreadable.Add(current.Prefix.TrimEnd('/'));
                continue;
            }

            visited++;
            onDirectory?.Invoke();

            if (skipContents?.Invoke(entries) == true)
            {
                continue;
            }

            foreach (var entry in entries)
            {
                var relativePath = current.Prefix + entry.Name;
                if (!IsRepresentable(entry.Name, relativePath))
                {
                    continue;
                }

                if (entry is DirectoryInfo directory)
                {
                    if (directory.LinkTarget is null && !excludeDirectory(directory))
                    {
                        pending.Push((directory, relativePath + "/"));
                    }
                }
                else if (entry is FileInfo file && match(file, relativePath) is { } found && (file.LinkTarget is null || TargetsInside(file, fullRoot)))
                {
                    files.Add((relativePath, found));
                }
            }
        }

        files.Sort((a, b) => string.CompareOrdinal(a.RelativePath, b.RelativePath));
        unreadable.Sort(StringComparer.Ordinal);
        return new DirectoryWalk<T>([.. files.Select(f => f.File)], visited, unreadable);
    }

    private static ConfigFile? Match(FileInfo file, string relativePath)
    {
        if (_generatedNameMarkers.Any(marker => file.Name.Contains(marker, StringComparison.OrdinalIgnoreCase)))
        {
            return null;
        }

        var json = SettingsFileName().Match(file.Name);
        if (json.Success)
        {
            return new ConfigFile(file.FullName, relativePath, Variant(json), ConfigFormat.Json);
        }

        var xml = NamedXmlFileName().Match(file.Name);
        if (xml.Success)
        {
            return new ConfigFile(file.FullName, relativePath, Variant(xml), ConfigFormat.NamedXml);
        }

        return file.Name.EndsWith(".config", StringComparison.OrdinalIgnoreCase) || file.Name.EndsWith(".xml", StringComparison.OrdinalIgnoreCase)
            ? new ConfigFile(file.FullName, relativePath, null, ConfigFormat.OtherXml)
            : null;
    }

    private static string? Variant(Match match)
    {
        var variant = match.Groups["variant"];
        return variant.Success ? variant.Value[..Math.Min(variant.Length, MaxVariantLength)] : null;
    }

    /// <summary>A backslash (possible outside Windows) or an over-long path cannot be put in a finding.</summary>
    private static bool IsRepresentable(string name, string relativePath) =>
        relativePath.Length <= MaxRelativePathLength
        && !name.Contains('\\', StringComparison.Ordinal)
        && !(relativePath.Length >= 2 && relativePath[1] == ':' && char.IsAsciiLetter(relativePath[0]));

    /// <summary>The final target exists under the root, without passing through another directory link.</summary>
    private static bool TargetsInside(FileInfo link, string root)
    {
        try
        {
            if (link.ResolveLinkTarget(returnFinalTarget: true) is not FileInfo { Exists: true } target)
            {
                return false;
            }

            var comparison = OperatingSystem.IsWindows() ? StringComparison.OrdinalIgnoreCase : StringComparison.Ordinal;
            for (var directory = target.Directory; directory is not null; directory = directory.Parent)
            {
                if (string.Equals(Path.TrimEndingDirectorySeparator(directory.FullName), root, comparison))
                {
                    return true;
                }

                if (directory.LinkTarget is not null)
                {
                    return false;
                }
            }

            return false;
        }
        catch (Exception ex) when (ex is IOException or UnauthorizedAccessException)
        {
            return false;
        }
    }
}
