namespace OutboundLens.Analyzer.Core.Protocol;

/// <summary>Protocol version negotiation (research R4): same major accepted, any minor; replies carry <see cref="Current"/>.</summary>
public static class ProtocolVersions
{
    public const string Current = "1.5";

    public const int SupportedMajor = 1;

    public static IReadOnlyList<string> Supported { get; } = [Current];
}
