using System.Globalization;
using System.Text.Json;

namespace OutboundLens.Analyzer;

/// <summary>
/// Writes JSON-lines log records <c>{"ts","level","event","fields"}</c> to stderr (contracts/analyzer-protocol.md).
/// Callers pass only fixed event names and non-content fields: never request payloads or environment values.
/// </summary>
internal sealed class StderrJsonLogger(Stream stderr)
{
    private readonly Lock _gate = new();

    public void Info(string eventName, params ReadOnlySpan<(string Key, object? Value)> fields) => Write("info", eventName, fields);

    public void Warn(string eventName, params ReadOnlySpan<(string Key, object? Value)> fields) => Write("warn", eventName, fields);

    public void Error(string eventName, params ReadOnlySpan<(string Key, object? Value)> fields) => Write("error", eventName, fields);

    private void Write(string level, string eventName, ReadOnlySpan<(string Key, object? Value)> fields)
    {
        using var buffer = new MemoryStream();
        using (var writer = new Utf8JsonWriter(buffer))
        {
            writer.WriteStartObject();
            writer.WriteString("ts", DateTime.UtcNow.ToString("yyyy-MM-dd'T'HH:mm:ss.fff'Z'", CultureInfo.InvariantCulture));
            writer.WriteString("level", level);
            writer.WriteString("event", eventName);
            writer.WriteStartObject("fields");
            foreach (var (key, value) in fields)
            {
                switch (value)
                {
                    case null:
                        writer.WriteNull(key);
                        break;
                    case bool b:
                        writer.WriteBoolean(key, b);
                        break;
                    case int i:
                        writer.WriteNumber(key, i);
                        break;
                    case long l:
                        writer.WriteNumber(key, l);
                        break;
                    case double d:
                        writer.WriteNumber(key, d);
                        break;
                    default:
                        writer.WriteString(key, Convert.ToString(value, CultureInfo.InvariantCulture));
                        break;
                }
            }

            writer.WriteEndObject();
            writer.WriteEndObject();
        }

        buffer.WriteByte((byte)'\n');
        lock (_gate)
        {
            stderr.Write(buffer.GetBuffer(), 0, (int)buffer.Length);
            stderr.Flush();
        }
    }
}
