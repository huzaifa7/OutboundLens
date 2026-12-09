namespace OutboundLens.Analyzer.Configuration.Recognition;

/// <summary>An external destination recognised in a value.</summary>
/// <param name="Kind">data-model.md ConfigurationFinding.kind.</param>
/// <param name="Status">data-model.md ConfigurationFinding.status.</param>
/// <param name="IsLocal">Whether the destination is the local machine.</param>
/// <param name="Value">
/// The raw text of this endpoint: the whole value, or one entry of a list. Must be masked before it is shown.
/// </param>
internal sealed record RecognizedEndpoint(string Kind, string Status, bool IsLocal, string Value);
