namespace OutboundLens.Analyzer.Configuration.Recognition;

/// <summary>How the raw text is written, which decides how it is masked.</summary>
internal enum EndpointForm
{
    Url,
    ConnectionString,
    CacheConnectionString,
    Host,
    Share,

    /// <summary>The destination is a reference and the value is not of any form above.</summary>
    Reference,

    /// <summary>Looks like an address but cannot be parsed confidently, so it is masked whole.</summary>
    Unparsed,
}

/// <summary>An external destination recognised in a value.</summary>
/// <param name="Kind">data-model.md ConfigurationFinding.kind.</param>
/// <param name="Status">data-model.md ConfigurationFinding.status.</param>
/// <param name="IsLocal">Whether the destination is the local machine.</param>
/// <param name="Value">
/// The raw text of this endpoint: the whole value, or one entry of a list. Must be masked before it is shown.
/// </param>
/// <param name="Form">How <paramref name="Value"/> is written.</param>
/// <param name="References">The references in this endpoint; <paramref name="Value"/> holds their tokens.</param>
internal sealed record RecognizedEndpoint(
    string Kind,
    string Status,
    bool IsLocal,
    string Value,
    EndpointForm Form = EndpointForm.Url,
    IReadOnlyList<DetectedReference>? References = null);
