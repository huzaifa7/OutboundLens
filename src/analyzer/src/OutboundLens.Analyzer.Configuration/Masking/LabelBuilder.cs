namespace OutboundLens.Analyzer.Configuration.Masking;

/// <summary>Masked output and the label built from its permitted parts (discovery rules section 6).</summary>
/// <param name="Value">The masked value.</param>
/// <param name="Label">Null if no part may be used, so the key name is shown instead.</param>
internal sealed record MaskedText(string Value, string? Label);

/// <summary>
/// Labels are built only from parts that have already been masked: host and port, database, queue or topic,
/// share, and bucket or container name.
/// </summary>
internal static class LabelBuilder
{
    /// <summary><c>host/resource</c>, or whichever of the two there is. Masked parts are left out.</summary>
    public static string? Build(string? host, string? resource = null)
    {
        var parts = new[] { host, resource }
            .Where(p => !string.IsNullOrWhiteSpace(p) && p != TokenRules.Mask)
            .ToList();
        return parts.Count == 0 ? null : string.Join('/', parts);
    }
}
