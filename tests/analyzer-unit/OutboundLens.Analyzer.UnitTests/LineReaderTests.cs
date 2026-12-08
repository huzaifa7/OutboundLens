using System.Text;
using OutboundLens.Analyzer.Core;

namespace OutboundLens.Analyzer.UnitTests;

public sealed class LineReaderTests
{
    private static async Task<List<(string Text, bool Oversize)>> Read(string input, int maxBytes = 8)
    {
        using var stream = new MemoryStream(Encoding.UTF8.GetBytes(input));
        var lines = new List<(string, bool)>();
        await foreach (var line in LineReader.ReadLinesAsync(stream, maxBytes, TestContext.Current.CancellationToken))
        {
            lines.Add((Encoding.UTF8.GetString(line.Bytes.Span), line.Oversize));
        }

        return lines;
    }

    [Fact]
    public async Task Splits_on_newline_and_drops_a_trailing_carriage_return()
    {
        Assert.Equal([("a", false), ("bc", false), ("", false)], await Read("a\nbc\r\n\n"));
    }

    [Fact]
    public async Task Returns_a_final_line_without_a_terminator()
    {
        Assert.Equal([("a", false), ("tail", false)], await Read("a\ntail"));
    }

    [Fact]
    public async Task Accepts_a_line_of_exactly_the_limit_and_flags_a_longer_one()
    {
        Assert.Equal([("12345678", false), ("", true), ("ok", false)], await Read("12345678\r\n123456789\nok\n"));
    }

    [Fact]
    public async Task Flags_an_unterminated_oversize_line()
    {
        Assert.Equal([("", true)], await Read(new string('x', 100)));
    }
}
