using OutboundLens.Analyzer.Core.Protocol;

namespace OutboundLens.Analyzer.UnitTests.Source;

/// <summary>User Story 6: broken, huge or hostile files become diagnostics, and the rest is still reported.</summary>
public sealed class ResilienceTests : IDisposable
{
    private readonly SourceHarness _harness = new SourceHarness()
        .Add("Good.cs", """class Good { const string ApiUrl = "https://good.invalid/"; }""");

    public void Dispose() => _harness.Dispose();

    private Diagnostic OnlyDiagnostic(string code, string file)
    {
        var diagnostic = Assert.Single(_harness.Diagnostics);
        Assert.Equal(code, diagnostic.Code);
        Assert.Equal("warning", diagnostic.Severity);
        Assert.Equal(file, diagnostic.Location!.FilePath);
        return diagnostic;
    }

    [Fact]
    public void A_file_with_syntax_errors_is_reported_and_still_analysed()
    {
        var summary = _harness
            .Add("Broken.cs", """
                class Broken
                {
                    const string ApiUrl = "https://broken.invalid/";
                    void Run( { secretLookingText
                }
                """)
            .Scan();

        var diagnostic = OnlyDiagnostic("scan.source_syntax_errors", "Broken.cs");
        Assert.Equal(4, diagnostic.Location!.Line);
        Assert.NotNull(diagnostic.Location.Column);
        Assert.DoesNotContain("secretLookingText", diagnostic.Message, StringComparison.Ordinal);
        Assert.DoesNotContain("expected", diagnostic.Message, StringComparison.OrdinalIgnoreCase);
        Assert.Equal(["Broken.cs", "Good.cs"], _harness.Findings.Select(f => f.Location.FilePath));
        Assert.Equal("partial", summary.State);
        Assert.Equal(2, summary.FilesAnalysed);
    }

    [Fact]
    public void A_file_over_5_MB_is_skipped()
    {
        var summary = _harness.Add("Huge.cs", "//" + new string('x', 5 * 1024 * 1024)).Scan();

        OnlyDiagnostic("scan.file_too_large", "Huge.cs");
        Assert.Single(_harness.Findings);
        Assert.Equal("partial", summary.State);
        Assert.Equal(1, summary.FilesSkipped);
        Assert.Equal(2, summary.SourceFilesFound);
    }

    [Theory]
    [InlineData("class Deep { string Url = \"a\"", " + \"a\"", "; }")]
    [InlineData("class Deep { object o = ", "(", "1; }")]
    [InlineData("", "class C { ", "")]
    [InlineData("class Deep { ", "A<", " x; }")]
    [InlineData("class Deep { object o = ", "[", "1; }")]
    [InlineData("class Deep { object o = ", "$\"{", "1; }")]
    [InlineData("class Deep { object o = ", "$\"{(", "1; }")]
    [InlineData("class Deep { bool o = x is ", "not ", "null; }")]
    [InlineData("class Deep { bool o = x is ", "{ A: ", "1; }")]

    [InlineData("class Deep { void M() { ", "if (a) b(); else ", "c(); } }")]
    [InlineData("", "#if A\n", "")]
    public void A_file_nested_too_deeply_is_skipped_without_crashing(string start, string repeated, string end)
    {
        var summary = _harness.Add("Deep.cs", start + string.Concat(Enumerable.Repeat(repeated, 20_000)) + end).Scan();

        var diagnostic = OnlyDiagnostic("scan.file_too_deep", "Deep.cs");
        Assert.DoesNotContain("64", diagnostic.Message, StringComparison.Ordinal);
        Assert.Equal("Good.cs", Assert.Single(_harness.Findings).Location.FilePath);
        Assert.Equal("partial", summary.State);
        Assert.Equal(1, summary.FilesSkipped);
    }

    /// <summary>The parser gives up on these itself, leaving a syntax error behind.</summary>
    [Theory]
    [InlineData("class Deep { object o = ", "!", "x; }")]
    [InlineData("class Deep { object o = ", "a => ", "c; }")]
    [InlineData("class Deep { object o = ", "a ? b : ", "c; }")]
    public void Nesting_the_parser_stops_at_itself_does_not_crash_either(string start, string repeated, string end)
    {
        _harness.Add("Deep.cs", start + string.Concat(Enumerable.Repeat(repeated, 20_000)) + end).Scan();

        Assert.Equal("Deep.cs", Assert.Single(_harness.Diagnostics).Location!.FilePath);
        Assert.Equal("Good.cs", Assert.Single(_harness.Findings).Location.FilePath);
    }

    [Fact]
    public void A_deeply_nested_directive_condition_is_skipped_without_crashing()
    {
        _harness.Add("Deep.cs", "#if " + new string('(', 100_000) + "A\n").Scan();

        OnlyDiagnostic("scan.file_too_deep", "Deep.cs");
    }

    [Theory]
    [InlineData("var less{0} = a < b;")]
    [InlineData("List<Dictionary<string, List<int>>> list{0};")]
    [InlineData("var text{0} = $\"{{a}} and {{b}}\";")]
    [InlineData("var flag{0} = a is not null;")]
    [InlineData("if (a) {{ b(); }}")]
    [InlineData("\n#if DEBUG\nb();\n#endif\n")]
    public void Many_ordinary_statements_are_not_mistaken_for_nesting(string statement)
    {
        var body = string.Concat(Enumerable.Range(0, 1000)
            .Select(i => string.Format(System.Globalization.CultureInfo.InvariantCulture, statement, i) + "\n"));

        _harness.Add("Many.cs", $"class Many {{ void Run() {{ {body} }} }}").Scan();

        Assert.DoesNotContain(_harness.Diagnostics, d => d.Code == "scan.file_too_deep");
    }

    [Fact]
    public void Ordinary_nesting_is_not_too_deep()
    {
        var url = "\"https://long.invalid/\"" + string.Concat(Enumerable.Repeat(" + \"a\"", 100));

        _harness.Add("Long.cs", $"class Long {{ const string ApiUrl = {url}; }}").Scan();

        Assert.Empty(_harness.Diagnostics);
        Assert.Equal(2, _harness.Findings.Count);
    }

    [Fact]
    public void A_file_that_cannot_be_read_is_reported()
    {
        Assert.SkipUnless(OperatingSystem.IsWindows(), "Only Windows refuses to open a locked file.");
        _harness.Add("Locked.cs", "class Locked { }");
        using var locked = new FileStream(Path.Combine(_harness.Root, "Locked.cs"), FileMode.Open, FileAccess.Read, FileShare.None);

        var summary = _harness.Scan();

        OnlyDiagnostic("scan.file_unreadable", "Locked.cs");
        Assert.Single(_harness.Findings);
        Assert.Equal("partial", summary.State);
        Assert.Equal(1, summary.FilesFailed);
    }

    [Fact]
    public void The_scan_stops_at_the_number_of_results_left_to_it()
    {
        var summary = _harness.Add("More.cs", """class More { const string ApiUrl = "https://more.invalid/"; }""").Scan(budget: 1);

        Assert.Single(_harness.Findings);
        Assert.Equal("scan.result_limit_reached", Assert.Single(_harness.Diagnostics).Code);
        Assert.Equal("partial", summary.State);
    }
}
