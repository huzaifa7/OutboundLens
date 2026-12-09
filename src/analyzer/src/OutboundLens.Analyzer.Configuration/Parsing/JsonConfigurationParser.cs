using System.Text;
using System.Text.Json;
using System.Text.Unicode;

namespace OutboundLens.Analyzer.Configuration.Parsing;

/// <summary>
/// Reads the string values of a settings file with their key paths and positions (research R3). Comments and
/// trailing commas are accepted, and every occurrence of a duplicate key is returned.
/// </summary>
internal static class JsonConfigurationParser
{
    private const int MaxDepth = 64;

    private sealed class Container(bool isArray)
    {
        public bool IsArray { get; } = isArray;

        public int NextIndex { get; set; }
    }

    public static IReadOnlyList<ConfigEntry> Parse(byte[] content)
    {
        var utf8 = ToUtf8(content);
        if (utf8.IndexOfAnyExcept(" \t\r\n"u8) < 0)
        {
            return [];
        }

        // One level more than allowed, so that being too deep can be told apart from being malformed.
        var reader = new Utf8JsonReader(utf8, new JsonReaderOptions
        {
            CommentHandling = JsonCommentHandling.Skip,
            AllowTrailingCommas = true,
            MaxDepth = MaxDepth + 1,
        });

        var entries = new List<ConfigEntry>();
        var containers = new Stack<Container>();
        var path = new List<string>();
        var propertyName = string.Empty;
        var line = 1;
        var column = 1;
        var scanned = 0;

        try
        {
            while (reader.Read())
            {
                switch (reader.TokenType)
                {
                    case JsonTokenType.PropertyName:
                        propertyName = reader.GetString()!;
                        break;

                    case JsonTokenType.EndObject:
                    case JsonTokenType.EndArray:
                        containers.Pop();
                        if (containers.Count > 0)
                        {
                            path.RemoveAt(path.Count - 1);
                        }

                        break;

                    case JsonTokenType.StartObject:
                    case JsonTokenType.StartArray:
                        if (containers.Count == MaxDepth)
                        {
                            throw new ConfigFileException("scan.file_too_deep");
                        }

                        if (containers.TryPeek(out var parent))
                        {
                            path.Add(Segment(parent, propertyName));
                        }

                        containers.Push(new Container(reader.TokenType == JsonTokenType.StartArray));
                        break;

                    default:
                        var segment = containers.TryPeek(out var owner) ? Segment(owner, propertyName) : null;
                        if (reader.TokenType == JsonTokenType.String)
                        {
                            Advance(utf8, ref scanned, (int)reader.TokenStartIndex, ref line, ref column);
                            string[] key = segment is null ? [.. path] : [.. path, segment];
                            entries.Add(new ConfigEntry(key, ':', reader.GetString()!, line, column));
                        }

                        break;
                }
            }
        }
        catch (JsonException ex)
        {
            throw new ConfigFileException(
                "scan.file_malformed",
                (int)(ex.LineNumber ?? 0) + 1,
                (int)(ex.BytePositionInLine ?? 0) + 1);
        }
        catch (InvalidOperationException)
        {
            // An escape that is not valid text, such as a lone surrogate.
            throw new ConfigFileException("scan.file_unreadable");
        }

        return entries;
    }

    private static string Segment(Container parent, string propertyName) =>
        parent.IsArray ? (parent.NextIndex++).ToString(System.Globalization.CultureInfo.InvariantCulture) : propertyName;

    /// <summary>Moves the 1-based position forward to <paramref name="offset"/>, counting characters, not bytes.</summary>
    private static void Advance(ReadOnlySpan<byte> utf8, ref int scanned, int offset, ref int line, ref int column)
    {
        var span = utf8[scanned..offset];
        var lastNewline = span.LastIndexOf((byte)'\n');
        if (lastNewline >= 0)
        {
            line += span.Count((byte)'\n');
            column = 1;
            span = span[(lastNewline + 1)..];
        }

        column += Encoding.UTF8.GetCharCount(span);
        scanned = offset;
    }

    /// <summary>The content without a byte-order mark, as valid UTF-8.</summary>
    private static ReadOnlySpan<byte> ToUtf8(byte[] content)
    {
        ReadOnlySpan<byte> bytes = content;
        if (bytes.StartsWith((ReadOnlySpan<byte>)[0xFF, 0xFE]))
        {
            return Transcode(bytes[2..], bigEndian: false);
        }

        if (bytes.StartsWith((ReadOnlySpan<byte>)[0xFE, 0xFF]))
        {
            return Transcode(bytes[2..], bigEndian: true);
        }

        if (bytes.StartsWith((ReadOnlySpan<byte>)[0xEF, 0xBB, 0xBF]))
        {
            bytes = bytes[3..];
        }

        return Utf8.IsValid(bytes) ? bytes : throw new ConfigFileException("scan.file_unreadable");
    }

    private static byte[] Transcode(ReadOnlySpan<byte> utf16, bool bigEndian)
    {
        try
        {
            var encoding = new UnicodeEncoding(bigEndian, byteOrderMark: false, throwOnInvalidBytes: true);
            return Encoding.UTF8.GetBytes(encoding.GetString(utf16));
        }
        catch (ArgumentException)
        {
            throw new ConfigFileException("scan.file_unreadable");
        }
    }
}
