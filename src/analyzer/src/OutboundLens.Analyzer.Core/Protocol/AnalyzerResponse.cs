using System.Text.Json.Serialization;

namespace OutboundLens.Analyzer.Core.Protocol;

/// <summary>
/// An analyzer → host response (data-model.md AnalyzerResponse): exactly one of <see cref="Result"/> or
/// <see cref="Error"/>; <see cref="Id"/> is null only with an error and is always written.
/// </summary>
public sealed record AnalyzerResponse
{
    public required string ProtocolVersion { get; init; }

    public required string? Id { get; init; }

    [JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)]
    public AnalyzerResult? Result { get; init; }

    [JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)]
    public AnalyzerError? Error { get; init; }

    public static AnalyzerResponse Success(string id, AnalyzerResult result) =>
        new() { ProtocolVersion = ProtocolVersions.Current, Id = id, Result = result };

    public static AnalyzerResponse Failure(string? id, string code, string message, AnalyzerErrorData? data = null) =>
        new()
        {
            ProtocolVersion = ProtocolVersions.Current,
            Id = id,
            Error = new AnalyzerError { Code = code, Message = message, Data = data },
        };
}
