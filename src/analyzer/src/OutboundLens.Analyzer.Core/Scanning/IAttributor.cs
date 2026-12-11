using OutboundLens.Analyzer.Core.Protocol;

namespace OutboundLens.Analyzer.Core.Scanning;

/// <summary>
/// Identifies the applications of the workspace folders and says which findings belong to which. Implemented
/// outside Core, which reads no files.
/// </summary>
public interface IAttributor
{
    /// <summary>
    /// Sends applications and review projects, then dependencies, then attributions and unassigned records.
    /// </summary>
    /// <returns>False if something was left out, which makes the scan partial.</returns>
    bool Attribute(IReadOnlyList<string> workspaceFolders, ScannedFindings findings, IAttributionSink sink, CancellationToken cancellationToken);
}

/// <summary>Every finding of a scan, each list in the order it was sent: configuration first, then source.</summary>
public sealed record ScannedFindings(IReadOnlyList<ConfigurationFinding> Configuration, IReadOnlyList<SourceFinding> Source);

/// <summary>Receives attribution's output.</summary>
public interface IAttributionSink
{
    /// <summary>Reports that work goes on; the counts do not change.</summary>
    void Heartbeat();

    /// <summary>Says how many C# project files there are, classified or not.</summary>
    void ProjectFiles(int count);

    void Add(Application application);

    void Add(ReviewProject project);

    void Add(ExternalDependency dependency);

    void Add(AttributionRecord attribution);

    void Add(Unassigned unassigned);

    void Add(Diagnostic diagnostic);
}
