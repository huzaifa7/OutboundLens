using System.Text.Json;
using System.Text.Json.Serialization;

namespace OutboundLens.Analyzer.Core.Protocol;

/// <summary>The result of a response: a <see cref="HealthResult"/> or a <see cref="ScanSummary"/>.</summary>
[JsonConverter(typeof(AnalyzerResultConverter))]
public abstract record AnalyzerResult;

/// <summary>Tells the two result shapes apart: only a health result has a <c>status</c> member.</summary>
internal sealed class AnalyzerResultConverter : JsonConverter<AnalyzerResult>
{
    public override AnalyzerResult? Read(ref Utf8JsonReader reader, Type typeToConvert, JsonSerializerOptions options)
    {
        using var document = JsonDocument.ParseValue(ref reader);
        var root = document.RootElement;
        if (root.ValueKind != JsonValueKind.Object)
        {
            throw new JsonException();
        }

        return root.TryGetProperty("status", out _)
            ? root.Deserialize(ProtocolJsonContext.Default.HealthResult)
            : root.Deserialize(ProtocolJsonContext.Default.ScanSummary);
    }

    public override void Write(Utf8JsonWriter writer, AnalyzerResult value, JsonSerializerOptions options)
    {
        switch (value)
        {
            case HealthResult health:
                JsonSerializer.Serialize(writer, health, ProtocolJsonContext.Default.HealthResult);
                break;
            case ScanSummary summary:
                JsonSerializer.Serialize(writer, summary, ProtocolJsonContext.Default.ScanSummary);
                break;
            default:
                throw new JsonException();
        }
    }
}
