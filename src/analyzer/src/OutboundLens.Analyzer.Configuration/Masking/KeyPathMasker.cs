using OutboundLens.Analyzer.Configuration.Recognition;

namespace OutboundLens.Analyzer.Configuration.Masking;

/// <summary>Key names are file content too: one that is an address or looks like a token is masked.</summary>
internal static class KeyPathMasker
{
    public static string MaskSegment(string segment)
    {
        if (segment.Contains("://", StringComparison.Ordinal))
        {
            return UrlText.TryParse(segment, out var url)
                ? AddressMasker.Url(url, segment, labelResource: false).Value
                : TokenRules.Mask;
        }

        if (segment.StartsWith(@"\\", StringComparison.Ordinal))
        {
            return AddressMasker.Share(segment)?.Value ?? TokenRules.Mask;
        }

        return segment.Contains('@', StringComparison.Ordinal) || TokenRules.IsTokenLike(segment) ? TokenRules.Mask : segment;
    }
}
