namespace OutboundLens.Analyzer.Tests.Shared;

/// <summary>Locates repository files relative to the repository root (the folder holding global.json and package.json).</summary>
internal static class RepoPaths
{
    private static readonly Lazy<string> _lazyRoot = new(FindRoot);

    public static string Root => _lazyRoot.Value;

    public static string Examples(string kind) => Path.Combine(Root, "src", "contracts", "examples", kind);

    public static string PublishedAnalyzer => Path.Combine(Root, "src", "extension", "dist", "analyzer", "OutboundLens.Analyzer.dll");

    /// <summary>Every example file for the given schema prefix, as (file name, compact JSON line).</summary>
    public static IEnumerable<(string Name, string Line)> ExampleLines(string kind, string prefix) =>
        Directory.EnumerateFiles(Examples(kind), prefix + "--*.json")
            .Order(StringComparer.Ordinal)
            .Select(path => (Path.GetFileName(path), System.Text.Json.Nodes.JsonNode.Parse(File.ReadAllText(path))!.ToJsonString()));

    private static string FindRoot()
    {
        for (var dir = new DirectoryInfo(AppContext.BaseDirectory); dir is not null; dir = dir.Parent)
        {
            if (File.Exists(Path.Combine(dir.FullName, "global.json")) && File.Exists(Path.Combine(dir.FullName, "package.json")))
            {
                return dir.FullName;
            }
        }

        throw new InvalidOperationException("Repository root not found above " + AppContext.BaseDirectory);
    }
}
