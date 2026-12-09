namespace OutboundLens.Analyzer.Configuration.Masking;

/// <summary>The file a finding comes from.</summary>
/// <param name="WorkspaceFolder">Index into the request's folders.</param>
/// <param name="FilePath">Path relative to that folder, with <c>/</c> separators.</param>
/// <param name="EnvironmentVariant">From the file name, e.g. <c>Production</c>.</param>
/// <param name="IsGitIgnored">False when it cannot be determined.</param>
internal sealed record FindingSource(int WorkspaceFolder, string FilePath, string? EnvironmentVariant, bool IsGitIgnored);
