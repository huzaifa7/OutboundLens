using OutboundLens.Analyzer.Core.Protocol;

namespace OutboundLens.Analyzer.UnitTests.Source.Patterns;

internal static class PatternAssert
{
    /// <summary>The code gives exactly one confirmed finding of the pattern.</summary>
    public static SourceFinding Detects(string code, string patternId, string category, string api)
    {
        var finding = Assert.Single(SourceHarness.Find(code));
        Assert.Equal(patternId, finding.PatternId);
        Assert.Equal(category, finding.Category);
        Assert.Equal(api, finding.Api);
        Assert.Equal("confirmed", finding.Status);
        return finding;
    }

    public static void ReportsNothing(string code) => Assert.Empty(SourceHarness.Find(code));
}
