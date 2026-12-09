namespace OutboundLens.Analyzer.Configuration.Files;

/// <summary>How a file is read, and how sure its name makes us that it is configuration.</summary>
internal enum ConfigFormat
{
    Json,

    /// <summary><c>web.config</c>, <c>app.config</c> and their transforms.</summary>
    NamedXml,

    /// <summary>Another XML file, analysed only if its content shows it is configuration.</summary>
    OtherXml,
}

/// <summary>A file that may be configuration.</summary>
/// <param name="FullPath">Where to read it. Never sent to the host or logged.</param>
/// <param name="RelativePath">Path relative to the workspace folder, with <c>/</c> separators.</param>
/// <param name="EnvironmentVariant">The middle part of the file name, e.g. <c>Production</c>.</param>
internal sealed record ConfigFile(string FullPath, string RelativePath, string? EnvironmentVariant, ConfigFormat Format);

/// <summary>What a walk of one workspace folder found.</summary>
/// <param name="Files">In ordinal order of relative path.</param>
/// <param name="DirectoriesVisited">Directories listed, including the folder itself.</param>
/// <param name="UnreadableDirectories">Relative paths that could not be listed; empty string for the folder itself.</param>
internal sealed record WalkResult(IReadOnlyList<ConfigFile> Files, int DirectoriesVisited, IReadOnlyList<string> UnreadableDirectories);
