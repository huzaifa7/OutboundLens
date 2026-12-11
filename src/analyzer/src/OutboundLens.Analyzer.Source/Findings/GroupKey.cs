using System.Security.Cryptography;
using System.Text;
using OutboundLens.Analyzer.Configuration.Masking;
using OutboundLens.Analyzer.Core.Protocol;

namespace OutboundLens.Analyzer.Source.Findings;

/// <summary>
/// Which occurrences refer to the same destination (spec FR-017, research R8). It is made only from what a
/// finding already shows, so no hash is ever derived from a secret.
/// </summary>
internal static class GroupKey
{
    /// <summary>The finding with its group set. One that names no particular destination is a group by itself.</summary>
    public static SourceFinding Apply(SourceFinding finding)
    {
        string? destination;
        if (finding.Status == "unresolved")
        {
            destination = finding.Reference is { Name: { } name } reference ? $"{reference.Type}\0{name}" : null;
        }
        else
        {
            destination = DestinationKey.Of(finding.MaskedValue, finding.LiteralType == "connection_string");
        }

        if (destination is null)
        {
            return finding with { GroupKey = finding.Id };
        }

        var identity = $"group\0{finding.Category}\0{finding.Status}\0{finding.LiteralType}\0{destination}";
        return finding with { GroupKey = Convert.ToHexStringLower(SHA256.HashData(Encoding.UTF8.GetBytes(identity)).AsSpan(0, 16)) };
    }
}
