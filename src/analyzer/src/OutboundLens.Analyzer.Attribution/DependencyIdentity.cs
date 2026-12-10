using System.Security.Cryptography;
using System.Text;
using OutboundLens.Analyzer.Configuration.Masking;
using OutboundLens.Analyzer.Core.Protocol;

namespace OutboundLens.Analyzer.Attribution;

/// <summary>
/// Which findings are evidence of one dependency (research R5). A resolved destination is the same
/// dependency wherever it is found. An unresolved one is only a name, so it is the same only within a scope:
/// an application, or where there is none, a project or file.
/// </summary>
internal static class DependencyIdentity
{
    private const string Unresolved = "unresolved";

    public static ExternalDependency Of(SourceFinding finding, string scope)
    {
        var unresolved = finding.Status == Unresolved;
        return new ExternalDependency
        {
            Id = unresolved ? Hash("source", finding.GroupKey, scope) : Hash("source", finding.GroupKey),
            Origin = "source",
            Category = finding.Category,
            Unresolved = unresolved,
        };
    }

    public static ExternalDependency Of(ConfigurationFinding finding, string scope)
    {
        var unresolved = finding.Status == Unresolved;
        return new ExternalDependency
        {
            Id = unresolved ? UnresolvedId(finding, scope) : ResolvedId(finding),
            Origin = "configuration",
            Category = "other",
            Unresolved = unresolved,
        };
    }

    private static string ResolvedId(ConfigurationFinding finding) =>
        DestinationKey.Of(finding.MaskedValue, finding.Kind == "connection_string") is { } destination
            ? Hash("configuration", finding.Kind, finding.Status, destination)
            : Alone(finding);

    private static string UnresolvedId(ConfigurationFinding finding, string scope)
    {
        if (finding.References is not { Count: > 0 } references || references.Any(r => string.IsNullOrEmpty(r.Name)))
        {
            return Alone(finding);
        }

        var named = references.Select(r => $"{r.Type}\0{r.Name}").Distinct().Order(StringComparer.Ordinal);
        return Hash(["configuration", Unresolved, scope, .. named]);
    }

    /// <summary>A dependency of its own, for a finding that nothing shows to be the same as another.</summary>
    private static string Alone(ConfigurationFinding finding) => Hash("configuration", "finding", finding.Id);

    private static string Hash(params string[] parts) =>
        Convert.ToHexStringLower(SHA256.HashData(Encoding.UTF8.GetBytes(string.Join('\0', parts))).AsSpan(0, 16));
}
