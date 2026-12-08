using System.Text.Json;
using System.Text.Json.Serialization;

namespace OutboundLens.Analyzer.Core.Protocol;

/// <summary>
/// Source-generated, reflection-free serialisation for the protocol. Unknown members, duplicate
/// properties, missing required members and nulls in non-nullable members are all rejected.
/// </summary>
[JsonSourceGenerationOptions(
    PropertyNamingPolicy = JsonKnownNamingPolicy.CamelCase,
    UnmappedMemberHandling = JsonUnmappedMemberHandling.Disallow,
    RespectNullableAnnotations = true,
    RespectRequiredConstructorParameters = true,
    AllowDuplicateProperties = false,
    WriteIndented = false)]
[JsonSerializable(typeof(AnalyzerRequest))]
[JsonSerializable(typeof(AnalyzerResponse))]
public sealed partial class ProtocolJsonContext : JsonSerializerContext;

/// <summary>Writes responses as single UTF-8 lines (without the terminating newline).</summary>
public static class ProtocolSerializer
{
    public static byte[] SerializeToUtf8(AnalyzerResponse response) =>
        JsonSerializer.SerializeToUtf8Bytes(response, ProtocolJsonContext.Default.AnalyzerResponse);

    public static string SerializeToString(AnalyzerResponse response) =>
        JsonSerializer.Serialize(response, ProtocolJsonContext.Default.AnalyzerResponse);
}
