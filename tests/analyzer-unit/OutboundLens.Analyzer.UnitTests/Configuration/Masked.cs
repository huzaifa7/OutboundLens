using OutboundLens.Analyzer.Configuration.Masking;
using OutboundLens.Analyzer.Configuration.Parsing;
using OutboundLens.Analyzer.Configuration.Recognition;
using OutboundLens.Analyzer.Core.Protocol;

namespace OutboundLens.Analyzer.UnitTests.Configuration;

/// <summary>Runs a value through recognition and the finding factory: what would actually leave the analyzer.</summary>
internal static class Masked
{
    private static readonly FindingSource _source = new(0, "appsettings.json", null, false);

    public static IReadOnlyList<ConfigurationFinding> All(string key, string value) => All(key.Split(':'), value);

    public static IReadOnlyList<ConfigurationFinding> All(string[] key, string value)
    {
        var entry = new ConfigEntry(key, ':', value, 1, 1);
        return [.. ValueRecognizer.Recognize(entry).Select((endpoint, index) => FindingFactory.Create(_source, entry, endpoint, index))];
    }

    public static ConfigurationFinding One(string key, string value) => Assert.Single(All(key, value));

    public static string Value(string value, string key = "Api:Url") => One(key, value).MaskedValue;
}
