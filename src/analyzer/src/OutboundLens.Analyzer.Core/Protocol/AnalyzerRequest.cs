using System.Text.Json;

namespace OutboundLens.Analyzer.Core.Protocol;

/// <summary>A host → analyzer request (data-model.md AnalyzerRequest; schema analyzer-request.schema.json).</summary>
public sealed record AnalyzerRequest
{
    /// <summary>MAJOR.MINOR; the major must be <see cref="ProtocolVersions.SupportedMajor"/>.</summary>
    public required string ProtocolVersion { get; init; }

    /// <summary>A UUID chosen by the host and echoed on the response.</summary>
    public required string Id { get; init; }

    /// <summary>Kept as a string so an unknown method is reported as method_not_found, not invalid_request.</summary>
    public required string Method { get; init; }

    /// <summary>Method parameters; <c>{}</c> for health, <see cref="ScanRequestParams"/> for a scan. Checked per method by the dispatcher.</summary>
    public required JsonElement Params { get; init; }
}
