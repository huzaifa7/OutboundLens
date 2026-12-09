namespace OutboundLens.Analyzer.Configuration.Files;

/// <summary>A configuration file to analyse.</summary>
/// <param name="FullPath">Where to read it. Never sent to the host or logged.</param>
/// <param name="RelativePath">Path relative to the workspace folder, with <c>/</c> separators.</param>
/// <param name="EnvironmentVariant">The middle part of the file name, e.g. <c>Production</c>.</param>
internal sealed record ConfigFile(string FullPath, string RelativePath, string? EnvironmentVariant);

/// <summary>What a walk of one workspace folder found.</summary>
/// <param name="Files">In ordinal order of relative path.</param>
/// <param name="DirectoriesVisited">Directories listed, including the folder itself.</param>
/// <param name="UnreadableDirectories">Relative paths that could not be listed; empty string for the folder itself.</param>
internal sealed record WalkResult(IReadOnlyList<ConfigFile> Files, int DirectoriesVisited, IReadOnlyList<string> UnreadableDirectories);
