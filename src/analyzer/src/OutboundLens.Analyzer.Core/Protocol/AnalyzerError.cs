using System.Text.Json.Serialization;

namespace OutboundLens.Analyzer.Core.Protocol;

/// <summary>The error codes of data-model.md AnalyzerError.code.</summary>
public static class ErrorCodes
{
    public const string ParseError = "parse_error";
    public const string InvalidRequest = "invalid_request";
    public const string MethodNotFound = "method_not_found";
    public const string UnsupportedProtocolVersion = "unsupported_protocol_version";
    public const string InternalError = "internal_error";
}

/// <summary>An analyzer error (data-model.md AnalyzerError). <see cref="Message"/> is fixed text and never echoes input.</summary>
public sealed record AnalyzerError
{
    public const int MaxMessageLength = 500;

    public required string Code { get; init; }

    public required string Message { get; init; }

    [JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)]
    public AnalyzerErrorData? Data { get; init; }
}

/// <summary>Structured error detail; only <see cref="SupportedVersions"/> in protocol 1.0.</summary>
public sealed record AnalyzerErrorData
{
    [JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)]
    public IReadOnlyList<string>? SupportedVersions { get; init; }
}
