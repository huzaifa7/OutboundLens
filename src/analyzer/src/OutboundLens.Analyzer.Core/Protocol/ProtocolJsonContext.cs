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
[JsonSerializable(typeof(AnalyzerNotification))]
[JsonSerializable(typeof(HealthResult))]
[JsonSerializable(typeof(ScanSummary))]
[JsonSerializable(typeof(ScanRequestParams))]
[JsonSerializable(typeof(ConfigurationFinding))]
[JsonSerializable(typeof(SourceFinding))]
[JsonSerializable(typeof(Diagnostic))]
[JsonSerializable(typeof(Application))]
[JsonSerializable(typeof(ReviewProject))]
[JsonSerializable(typeof(ExternalDependency))]
[JsonSerializable(typeof(AttributionRecord))]
[JsonSerializable(typeof(Unassigned))]
public sealed partial class ProtocolJsonContext : JsonSerializerContext;

/// <summary>Writes responses and notifications as single UTF-8 lines (without the terminating newline).</summary>
public static class ProtocolSerializer
{
    public static byte[] SerializeToUtf8(AnalyzerResponse response) =>
        JsonSerializer.SerializeToUtf8Bytes(response, ProtocolJsonContext.Default.AnalyzerResponse);

    public static string SerializeToString(AnalyzerResponse response) =>
        JsonSerializer.Serialize(response, ProtocolJsonContext.Default.AnalyzerResponse);

    public static byte[] SerializeToUtf8(AnalyzerNotification notification) =>
        JsonSerializer.SerializeToUtf8Bytes(notification, ProtocolJsonContext.Default.AnalyzerNotification);

    public static string SerializeToString(AnalyzerNotification notification) =>
        JsonSerializer.Serialize(notification, ProtocolJsonContext.Default.AnalyzerNotification);
}
