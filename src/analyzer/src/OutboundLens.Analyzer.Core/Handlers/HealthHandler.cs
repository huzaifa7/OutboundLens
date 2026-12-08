using OutboundLens.Analyzer.Core.Protocol;

namespace OutboundLens.Analyzer.Core.Handlers;

/// <summary>Answers <c>health</c> with the F0 placeholder result. The versions are supplied by the host process.</summary>
public sealed class HealthHandler(string analyzerVersion, string runtimeVersion)
{
    public HealthResult Handle() => new()
    {
        Status = "ok",
        Placeholder = true,
        AnalyzerVersion = analyzerVersion,
        RuntimeVersion = runtimeVersion,
        SupportedProtocolVersions = ProtocolVersions.Supported,
        Capabilities = [],
    };
}
