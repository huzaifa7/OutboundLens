namespace OutboundLens.Analyzer.Configuration.Parsing;

/// <summary>
/// One value read from a configuration file. <paramref name="KeySegments"/> and <paramref name="Value"/> are
/// raw file content: they must only leave the analyzer through the finding factory.
/// </summary>
/// <param name="KeySegments">The path to the value, outermost first. Array items are their index.</param>
/// <param name="KeySeparator">How the path is written: <c>:</c> for JSON, <c>/</c> for XML.</param>
/// <param name="Value">The text of the value.</param>
/// <param name="Line">1-based line of the value.</param>
/// <param name="Column">1-based column of the value.</param>
internal sealed record ConfigEntry(IReadOnlyList<string> KeySegments, char KeySeparator, string Value, int Line, int Column);
