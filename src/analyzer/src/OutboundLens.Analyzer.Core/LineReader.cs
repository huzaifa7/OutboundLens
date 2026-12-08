using System.Buffers;
using System.Runtime.CompilerServices;

namespace OutboundLens.Analyzer.Core;

/// <summary>One input line: its bytes without the terminator, or <see cref="Oversize"/> when it exceeded the limit.</summary>
public readonly record struct InputLine(ReadOnlyMemory<byte> Bytes, bool Oversize);

/// <summary>
/// Splits a byte stream into <c>\n</c>-terminated lines (a trailing <c>\r</c> is dropped) without ever
/// buffering more than <c>maxBytes + 1</c> bytes of a line: longer lines are drained and reported as oversize.
/// </summary>
public static class LineReader
{
    public static async IAsyncEnumerable<InputLine> ReadLinesAsync(
        Stream input,
        int maxBytes,
        [EnumeratorCancellation] CancellationToken cancellationToken = default)
    {
        ArgumentNullException.ThrowIfNull(input);
        var line = new ArrayBufferWriter<byte>();
        var oversize = false;
        var buffer = new byte[64 * 1024];
        int read;
        while ((read = await input.ReadAsync(buffer, cancellationToken).ConfigureAwait(false)) > 0)
        {
            var chunk = buffer.AsMemory(0, read);
            while (!chunk.IsEmpty)
            {
                var newline = chunk.Span.IndexOf((byte)'\n');
                var part = newline < 0 ? chunk : chunk[..newline];
                if (!oversize)
                {
                    if (line.WrittenCount + part.Length > maxBytes + 1)
                    {
                        oversize = true;
                        line.ResetWrittenCount();
                    }
                    else
                    {
                        line.Write(part.Span);
                    }
                }

                if (newline < 0)
                {
                    break;
                }

                yield return Complete(line, oversize, maxBytes);
                line = new ArrayBufferWriter<byte>();
                oversize = false;
                chunk = chunk[(newline + 1)..];
            }
        }

        if (oversize || line.WrittenCount > 0)
        {
            yield return Complete(line, oversize, maxBytes);
        }
    }

    private static InputLine Complete(ArrayBufferWriter<byte> line, bool oversize, int maxBytes)
    {
        if (oversize)
        {
            return new InputLine(ReadOnlyMemory<byte>.Empty, Oversize: true);
        }

        var bytes = line.WrittenMemory;
        if (!bytes.IsEmpty && bytes.Span[^1] == (byte)'\r')
        {
            bytes = bytes[..^1];
        }

        return bytes.Length > maxBytes ? new InputLine(ReadOnlyMemory<byte>.Empty, Oversize: true) : new InputLine(bytes, Oversize: false);
    }
}
