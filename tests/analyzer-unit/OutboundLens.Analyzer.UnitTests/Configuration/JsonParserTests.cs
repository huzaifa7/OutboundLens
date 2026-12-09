using System.Text;
using OutboundLens.Analyzer.Configuration.Parsing;

namespace OutboundLens.Analyzer.UnitTests.Configuration;

public sealed class JsonParserTests
{
    private static List<ConfigEntry> Parse(string json) => [.. JsonConfigurationParser.Parse(Encoding.UTF8.GetBytes(json))];

    private static string Path(ConfigEntry entry) => string.Join(entry.KeySeparator, entry.KeySegments);

    [Fact]
    public void Nested_objects_and_arrays_give_key_paths()
    {
        var entries = Parse("""{"A":{"B":["x",{"C":"y"},["z"]]},"D":"w"}""");

        Assert.Equal(["A:B:0=x", "A:B:1:C=y", "A:B:2:0=z", "D=w"], entries.Select(e => $"{Path(e)}={e.Value}"));
    }

    [Fact]
    public void Only_string_values_are_returned()
    {
        Assert.Equal(["D"], Parse("""{"A":1,"B":true,"C":null,"D":"x","E":{},"F":[]}""").Select(Path));
    }

    [Fact]
    public void Lines_and_columns_point_at_the_value()
    {
        var entries = Parse("{\n  \"A\": \"x\",\r\n  \"Ünïcode\": \"y\", \"B\": \"z\"\n}");

        Assert.Equal([(2, 8), (3, 14), (3, 24)], entries.Select(e => (e.Line, e.Column)));
    }

    [Fact]
    public void Comments_and_trailing_commas_are_accepted()
    {
        var entries = Parse("// top\n{ /* block */ \"A\": \"x\", \"B\": [\"y\",], }");

        Assert.Equal(["x", "y"], entries.Select(e => e.Value));
    }

    [Fact]
    public void Every_occurrence_of_a_duplicate_key_is_returned()
    {
        var entries = Parse("{\"A\":\"first\",\n\"A\":\"second\"}");

        Assert.Equal([("first", 1), ("second", 2)], entries.Select(e => (e.Value, e.Line)));
    }

    [Theory]
    [InlineData("utf-8")]
    [InlineData("utf-16")]
    [InlineData("utf-16BE")]
    public void A_byte_order_mark_is_honoured(string name)
    {
        var encoding = Encoding.GetEncoding(name);
        byte[] bytes = [.. encoding.GetPreamble(), .. encoding.GetBytes("{\"Aé\":\"x\"}")];
        Assert.NotEmpty(encoding.GetPreamble());

        var entry = Assert.Single(JsonConfigurationParser.Parse(bytes));

        Assert.Equal(("Aé", "x", 1, 7), (Path(entry), entry.Value, entry.Line, entry.Column));
    }

    [Theory]
    [InlineData("")]
    [InlineData("  \n ")]
    public void An_empty_file_has_no_entries(string content)
    {
        Assert.Empty(Parse(content));
    }

    [Theory]
    [InlineData("{\"A\":", 1)]
    [InlineData("{\n\"A\" \"x\"}", 2)]
    [InlineData("not json", 1)]
    [InlineData("{} {}", 1)]
    public void Malformed_json_is_reported_with_its_line(string content, int line)
    {
        var exception = Assert.Throws<ConfigFileException>(() => Parse(content));

        Assert.Equal("scan.file_malformed", exception.Code);
        Assert.Equal(line, exception.Line);
    }

    [Fact]
    public void Invalid_text_encoding_is_reported_as_unreadable()
    {
        byte[] bytes = [.. "{\"A\":\""u8, 0xFF, 0xFE, 0xFD, .. "\"}"u8];

        var exception = Assert.Throws<ConfigFileException>(() => JsonConfigurationParser.Parse(bytes));

        Assert.Equal("scan.file_unreadable", exception.Code);
    }

    [Fact]
    public void Nesting_deeper_than_64_is_rejected()
    {
        static string Nested(int depth) => new string('[', depth) + new string(']', depth);

        Assert.Empty(Parse(Nested(64)));
        Assert.Equal("scan.file_too_deep", Assert.Throws<ConfigFileException>(() => Parse(Nested(65))).Code);
        Assert.Equal("scan.file_too_deep", Assert.Throws<ConfigFileException>(() => Parse(Nested(5000))).Code);
    }
}
