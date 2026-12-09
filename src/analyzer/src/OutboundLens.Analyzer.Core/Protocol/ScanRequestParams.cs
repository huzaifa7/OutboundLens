namespace OutboundLens.Analyzer.Core.Protocol;

/// <summary>Parameters of <c>scanConfiguration</c>.</summary>
public sealed record ScanRequestParams
{
    public const int MaxFolders = 50;

    public const int MaxPathLength = 4096;

    public required IReadOnlyList<ScanWorkspaceFolder> WorkspaceFolders { get; init; }
}

/// <summary>One folder to scan. The only absolute path in any contract; never logged.</summary>
public sealed record ScanWorkspaceFolder
{
    public required string Path { get; init; }
}
