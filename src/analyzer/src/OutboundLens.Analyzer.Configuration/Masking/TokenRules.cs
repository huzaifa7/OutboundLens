namespace OutboundLens.Analyzer.Configuration.Masking;

/// <summary>The "token-like" test of the discovery rules, section 6.</summary>
internal static class TokenRules
{
    public const string Mask = "***";

    private const int MixedLength = 20;
    private const int AnyLength = 32;

    /// <summary>After percent-decoding: 20+ characters with both letters and digits, or 32+ of any kind.</summary>
    public static bool IsTokenLike(string text)
    {
        var decoded = Uri.UnescapeDataString(text);
        return decoded.Length >= AnyLength || (decoded.Length >= MixedLength && HasLettersAndDigits(decoded));
    }

    public static bool HasLettersAndDigits(string text) => text.Any(char.IsLetter) && text.Any(char.IsDigit);
}
