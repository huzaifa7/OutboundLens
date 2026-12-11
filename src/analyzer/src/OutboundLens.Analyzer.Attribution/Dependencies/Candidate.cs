using System.Globalization;
using OutboundLens.Analyzer.Configuration.Masking;
using OutboundLens.Analyzer.Core.Protocol;

namespace OutboundLens.Analyzer.Attribution.Dependencies;

/// <summary>A finding as grouping sees it. Everything in it comes from the finding's masked output.</summary>
internal sealed record Candidate
{
    private const string ConfigurationKey = "configuration_key";

    public required string FindingId { get; init; }

    public required bool IsSource { get; init; }

    public required string Status { get; init; }

    /// <summary>What this finding shows by itself, which may be unclassified.</summary>
    public required string Category { get; init; }

    /// <summary>The products this finding names, by its client library, its scheme or its host.</summary>
    public IReadOnlyList<string> Names { get; init; } = [];

    /// <summary>Where it points, if its value shows that.</summary>
    public Destination? Destination { get; init; }

    /// <summary>What an unresolved finding points at, as "type, name".</summary>
    public IReadOnlyList<(string Type, string? Name)> References { get; init; } = [];

    /// <summary>
    /// What tells it from others that show neither a destination nor a name: folder, file and key path, or
    /// folder, file, class, method and pattern. Never a line or a column.
    /// </summary>
    public required IReadOnlyList<string> Place { get; init; }

    /// <summary>The key path of a configuration declaration, as shown.</summary>
    public string? KeyPath { get; init; }

    /// <summary>The configuration key that unresolved source code reads, if it can be named.</summary>
    public string? ReadsSetting =>
        IsSource && Status == "unresolved" && References is [(ConfigurationKey, { Length: > 0 } name)] ? name : null;

    public static Candidate Of(ConfigurationFinding finding) => new()
    {
        FindingId = finding.Id,
        IsSource = false,
        Status = finding.Status,
        Category = Classification.Of(finding),
        Names = Named(null, finding.MaskedValue, finding.Kind == "connection_string"),
        Destination = finding.Status == "unresolved"
            ? null
            : DestinationKey.Of(finding.MaskedValue, finding.Kind == "connection_string"),
        References = [.. (finding.References ?? []).Select(r => (r.Type, r.Name))],
        Place = [Number(finding.WorkspaceFolder), finding.Location.FilePath, finding.ConfigKeyPath],
        KeyPath = finding.ConfigKeyPath,
    };

    public static Candidate Of(SourceFinding finding) => new()
    {
        FindingId = finding.Id,
        IsSource = true,
        Status = finding.Status,
        Category = Classification.Of(finding),
        Names = Named(
            Products.OfCode(finding.PatternId, finding.Api),
            finding.MaskedValue,
            finding.LiteralType == "connection_string"),
        Destination = finding.Status == "unresolved"
            ? null
            : DestinationKey.Of(finding.MaskedValue, finding.LiteralType == "connection_string"),
        References = finding.Reference is { } reference ? [(reference.Type, reference.Name)] : [],
        Place =
        [
            Number(finding.WorkspaceFolder),
            finding.Location.FilePath,
            finding.ContainingType ?? string.Empty,
            finding.ContainingMember ?? string.Empty,
            finding.PatternId,
        ],
    };

    private static List<string> Named(string? byCode, string value, bool isConnectionString)
    {
        var scheme = isConnectionString ? null : Products.OfScheme(Classification.SchemeOf(value));
        var host = DestinationKey.Of(value, isConnectionString)?.Host;
        var byHost = host is null ? null : Products.OfHost(host.Split(',')[0])?.Product;
        return [.. new[] { byCode, scheme, byHost }.OfType<string>()];
    }

    private static string Number(int value) => value.ToString(CultureInfo.InvariantCulture);
}
