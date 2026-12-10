using OutboundLens.Analyzer.Configuration.Recognition;

namespace OutboundLens.Analyzer.Configuration.Masking;

/// <summary>Masks a recognised endpoint according to its form. Both finding factories go through here.</summary>
internal static class EndpointMasker
{
    /// <summary>Null if the value cannot be masked with confidence, so nothing of it may be shown.</summary>
    /// <param name="endpoint">What was recognised.</param>
    /// <param name="keyPath">The names leading to the value, which can show that it is secret.</param>
    public static MaskedText? TryMask(RecognizedEndpoint endpoint, string keyPath)
    {
        try
        {
            return endpoint.Form switch
            {
                EndpointForm.ConnectionString => ConnectionStringMasker.Mask(endpoint.Value),
                EndpointForm.CacheConnectionString => ConnectionStringMasker.MaskCache(endpoint.Value),
                EndpointForm.Url => UrlText.TryParse(endpoint.Value, out var url)
                    ? AddressMasker.Url(url, keyPath, labelResource: endpoint.Kind != "web_address")
                    : null,
                EndpointForm.Host => HostEntryText.TryParse(endpoint.Value, out var entry) ? AddressMasker.Host(entry) : null,
                EndpointForm.Share => AddressMasker.Share(endpoint.Value),
                EndpointForm.Reference => MaskReference(endpoint),
                _ => null,
            };
        }
#pragma warning disable CA1031 // Whatever goes wrong while masking, the value must not be shown.
        catch (Exception)
#pragma warning restore CA1031
        {
            return null;
        }
    }

    /// <summary>The leading reference; any text after it is masked.</summary>
    private static MaskedText MaskReference(RecognizedEndpoint endpoint)
    {
        var first = endpoint.References![0].Token;
        return new MaskedText(endpoint.Value == first ? first : first + TokenRules.Mask, null);
    }
}
