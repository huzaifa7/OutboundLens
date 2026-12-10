using System.Globalization;
using System.Security.Cryptography;
using System.Text;
using Microsoft.CodeAnalysis;
using OutboundLens.Analyzer.Configuration.Masking;
using OutboundLens.Analyzer.Configuration.Parsing;
using OutboundLens.Analyzer.Configuration.Recognition;
using OutboundLens.Analyzer.Core.Protocol;
using OutboundLens.Analyzer.Source.Analysis;

namespace OutboundLens.Analyzer.Source.Findings;

/// <summary>
/// The only way to create a <see cref="SourceFinding"/> (the scope guard enforces it), so that no text from
/// a source file can leave the analyzer without being recognised and masked by the Feature 1 rules.
/// </summary>
internal static class SourceFindingFactory
{
    private const string NamedPatternId = "literal.named";
    private const string NamedApi = "Named value";
    private const int MaxValueLength = 1024;
    private const int MaxLabelLength = 200;
    private const int MaxNameLength = 512;

    private static readonly string[] _messagingSchemes = ["amqp", "amqps", "kafka", "mqtt", "mqtts", "nats"];

    private static readonly string[] _databaseSchemes = ["mongodb", "mongodb+srv", "postgres", "postgresql", "mysql", "sqlserver"];

    /// <summary>Names that hold an identifier written like an address, which nothing connects to.</summary>
    private static readonly string[] _identifierNames = ["XmlNamespace", "Xmlns", "NamespaceUri", "SchemaUri", "SchemaUrl"];

    private static readonly SourceReference _expression = new() { Type = "expression" };

    /// <summary>The findings of one use of a catalogued pattern: none, one, or one per endpoint of a list.</summary>
    public static IReadOnlyList<SourceFinding> ForPattern(int workspaceFolder, Candidate candidate, Resolution resolution)
    {
        var entry = candidate.Entry;
        var site = new Site(workspaceFolder, entry.PatternId, candidate.Api, candidate.Destination, resolution);
        var mayBeUnresolved = candidate.IsEstablished && entry.ReportsNonLiteral;
        if (resolution.Text is not { } text)
        {
            return mayBeUnresolved ? [Unresolved(site, entry.Category, 0)] : [];
        }

        var key = entry.Key ?? entry.Members[0];
        if (entry.Key is null && entry.Members.Count > 1)
        {
            key = candidate.Api[(candidate.Api.LastIndexOf('.') + 1)..];
        }

        var endpoints = ValueRecognizer.Recognize(new ConfigEntry([key], ':', text, 0, 0));
        var isAbsolute = text.Contains("://", StringComparison.Ordinal);
        if (endpoints.Count == 0)
        {
            // Relative addresses and local files are not external; anything else stated here is, but unreadable.
            if (string.IsNullOrWhiteSpace(text) || (entry.RequiresAbsoluteAddress && !isAbsolute) || ValueRecognizer.IsLocalFile(text))
            {
                return [];
            }

            endpoints = [new RecognizedEndpoint("unknown", "inferred", false, text.Trim(), EndpointForm.Unparsed)];
        }

        var findings = new List<SourceFinding>();
        for (var index = 0; index < endpoints.Count; index++)
        {
            var endpoint = endpoints[index];
            if (endpoint.Status == "unresolved")
            {
                if (mayBeUnresolved)
                {
                    findings.Add(Unresolved(site, entry.Category, index));
                }
            }
            else if (!entry.RequiresAbsoluteAddress || isAbsolute)
            {
                findings.Add(Resolved(site, endpoint, key, entry.Category, candidate.IsEstablished, index));
            }
        }

        return findings;
    }

    /// <summary>The findings of a literal assigned to a name that says it is an address (FR-009).</summary>
    public static IReadOnlyList<SourceFinding> ForNamedLiteral(
        int workspaceFolder,
        string name,
        SyntaxNode value,
        Resolution resolution)
    {
        if (resolution.Text is not { } text
            || _identifierNames.Any(n => name.Contains(n, StringComparison.OrdinalIgnoreCase))
            || IsSchemaAddress(text))
        {
            return [];
        }

        var containing = ContainingMember.Of(value);
        IReadOnlyList<string> segments = containing.Type is { } type ? [type, name] : [name];
        if (!KeyRules.IsEndpointKey(segments))
        {
            return [];
        }

        var site = new Site(workspaceFolder, NamedPatternId, NamedApi, value, resolution with { Names = [name, .. resolution.Names] });
        var findings = new List<SourceFinding>();
        var endpoints = ValueRecognizer.Recognize(new ConfigEntry(segments, ':', text, 0, 0));
        for (var index = 0; index < endpoints.Count; index++)
        {
            if (endpoints[index].Status != "unresolved")
            {
                findings.Add(Resolved(site, endpoints[index], name, CategoryOf(endpoints[index]), established: false, index));
            }
        }

        return findings;
    }

    /// <summary>Where a finding comes from.</summary>
    private sealed record Site(int WorkspaceFolder, string PatternId, string Api, SyntaxNode Node, Resolution Resolution);

    private static SourceFinding Resolved(Site site, RecognizedEndpoint endpoint, string key, string category, bool established, int index)
    {
        var containing = ContainingMember.Of(site.Node);
        var names = new[] { containing.Type, containing.Member }.OfType<string>().Concat(site.Resolution.Names).Append(key);
        var masked = EndpointMasker.TryMask(endpoint, string.Join(' ', names));

        var value = masked?.Value ?? TokenRules.Mask;
        var label = masked?.Label ?? site.Api;
        foreach (var reference in endpoint.References ?? [])
        {
            value = value.Replace(reference.Token, reference.Display(showName: true), StringComparison.Ordinal);
            label = label.Replace(reference.Token, reference.Display(showName: true), StringComparison.Ordinal);
        }

        return GroupKey.Apply(Create(site, containing, index) with
        {
            Status = masked is not null && established ? "confirmed" : "inferred",
            Category = category,
            LiteralType = masked is null ? "unknown" : endpoint.Kind,
            Label = Truncate(label, MaxLabelLength),
            MaskedValue = Truncate(value, MaxValueLength),
            IsLocal = masked is not null && endpoint.IsLocal,
        });
    }

    /// <summary>Nothing of the destination is shown: only where it comes from, if that is named.</summary>
    private static SourceFinding Unresolved(Site site, string category, int index)
    {
        var reference = site.Resolution.Reference ?? _expression;
        return GroupKey.Apply(Create(site, ContainingMember.Of(site.Node), index) with
        {
            Status = "unresolved",
            Category = category,
            LiteralType = "none",
            Label = Truncate(reference.Name ?? site.Api, MaxLabelLength),
            MaskedValue = string.Empty,
            DeclaredAt = null,
            Reference = reference,
        });
    }

    /// <summary>A finding with everything that does not depend on the destination.</summary>
    private static SourceFinding Create(Site site, ContainingMember containing, int endpointIndex)
    {
        var location = Locate(site.Node);
        var id = Hash(string.Create(
            CultureInfo.InvariantCulture,
            $"{site.WorkspaceFolder}\0{location.FilePath}\0{location.Line}\0{location.Column}\0{site.PatternId}\0{endpointIndex}"));
        return new SourceFinding
        {
            Id = id,
            GroupKey = id,
            Status = "unresolved",
            Category = "other",
            LiteralType = "none",
            Label = site.Api,
            MaskedValue = string.Empty,
            PatternId = site.PatternId,
            Api = site.Api,
            Location = location,
            DeclaredAt = site.Resolution.DeclaredAt is { } declared ? Locate(declared) : null,
            WorkspaceFolder = site.WorkspaceFolder,
            ContainingType = MaskName(containing.Type),
            ContainingMember = MaskName(containing.Member),
            IsLocal = false,
            IsGitIgnored = false,
        };
    }

    private static SourceLocation Locate(SyntaxNode node)
    {
        var start = node.SyntaxTree.GetLineSpan(node.Span).StartLinePosition;
        return new SourceLocation { FilePath = node.SyntaxTree.FilePath, Line = start.Line + 1, Column = start.Character + 1 };
    }

    /// <summary>Type and member names are file content too.</summary>
    private static string? MaskName(string? name) =>
        string.IsNullOrEmpty(name)
            ? null
            : Truncate(string.Join('.', name.Split('.').Select(KeyPathMasker.MaskSegment)), MaxNameLength);

    private static string CategoryOf(RecognizedEndpoint endpoint)
    {
        switch (endpoint.Kind)
        {
            case "web_address":
                return "http-api";
            case "storage_endpoint":
                return "storage";
            case "broker_address":
                return "messaging";
        }

        if (endpoint.Form == EndpointForm.CacheConnectionString)
        {
            return "cache";
        }

        var scheme = UrlText.SchemeOf(endpoint.Value)?.ToLowerInvariant();
        return scheme switch
        {
            "redis" or "rediss" => "cache",
            not null when _messagingSchemes.Contains(scheme) => "messaging",
            not null when _databaseSchemes.Contains(scheme) => "database",
            _ => "other",
        };
    }

    private static bool IsSchemaAddress(string text) =>
        text.StartsWith("http://schemas.", StringComparison.OrdinalIgnoreCase)
        || text.StartsWith("https://schemas.", StringComparison.OrdinalIgnoreCase)
        || text.StartsWith("http://www.w3.org/", StringComparison.OrdinalIgnoreCase);

    /// <summary>Hashes where something is, never what it is.</summary>
    private static string Hash(string identity) =>
        Convert.ToHexStringLower(SHA256.HashData(Encoding.UTF8.GetBytes(identity)).AsSpan(0, 16));

    private static string Truncate(string text, int maxLength)
    {
        if (text.Length <= maxLength)
        {
            return text;
        }

        var end = maxLength - 1;
        if (char.IsHighSurrogate(text[end - 1]))
        {
            end--;
        }

        return string.Concat(text.AsSpan(0, end), "…");
    }
}
