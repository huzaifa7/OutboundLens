using System.Globalization;
using System.Security.Cryptography;
using System.Text;
using OutboundLens.Analyzer.Configuration.Parsing;
using OutboundLens.Analyzer.Configuration.Recognition;
using OutboundLens.Analyzer.Core.Protocol;

namespace OutboundLens.Analyzer.Configuration.Masking;

/// <summary>
/// The only way to create a <see cref="ConfigurationFinding"/> (the scope guard enforces it), so that no raw
/// configuration text can leave the analyzer without being masked here.
/// </summary>
internal static class FindingFactory
{
    private const int MaxValueLength = 1024;
    private const int MaxKeyPathLength = 512;
    private const int MaxLabelLength = 200;
    private const string EmptyKey = "(empty)";

    public static ConfigurationFinding Create(FindingSource source, ConfigEntry entry, RecognizedEndpoint endpoint, int endpointIndex)
    {
        var segments = entry.KeySegments.Select(KeyPathMasker.MaskSegment).ToList();
        var keyPath = Truncate(NotEmpty(string.Join(entry.KeySeparator, segments)), MaxKeyPathLength);
        var masked = EndpointMasker.TryMask(endpoint, string.Join(' ', entry.KeySegments));

        var unresolved = endpoint.Status == "unresolved";
        var value = masked?.Value ?? TokenRules.Mask;

        // An unresolved destination is not known, so its entry is named after its key.
        var label = (unresolved ? null : masked?.Label) ?? NotEmpty(KeyName(segments));

        // A name is shown only where the reference survived masking.
        var references = new List<ConfigurationReference>();
        foreach (var reference in endpoint.References ?? [])
        {
            var visible = value.Contains(reference.Token, StringComparison.Ordinal);
            references.Add(new ConfigurationReference { Type = reference.Type, Name = visible ? reference.Name : null });
            value = value.Replace(reference.Token, reference.Display(showName: true), StringComparison.Ordinal);
            label = label.Replace(reference.Token, reference.Display(showName: true), StringComparison.Ordinal);
        }

        return new ConfigurationFinding
        {
            Id = Id(source, keyPath, entry, endpointIndex),
            Status = masked is null && !unresolved ? "inferred" : endpoint.Status,
            Kind = masked is null ? "unknown" : endpoint.Kind,
            Label = Truncate(label, MaxLabelLength),
            MaskedValue = Truncate(value, MaxValueLength),
            References = references.Count == 0 ? null : references,
            Location = new SourceLocation { FilePath = source.FilePath, Line = entry.Line, Column = entry.Column },
            WorkspaceFolder = source.WorkspaceFolder,
            ConfigKeyPath = keyPath,
            EnvironmentVariant = source.EnvironmentVariant,
            IsLocal = masked is not null && endpoint.IsLocal,
            IsGitIgnored = source.IsGitIgnored,
        };
    }

    /// <summary>The last segment that is not an array index.</summary>
    private static string KeyName(List<string> segments) =>
        segments.LastOrDefault(s => s.Length == 0 || !s.All(char.IsAsciiDigit)) ?? segments.LastOrDefault() ?? string.Empty;

    /// <summary>Hashes where the value is, never what it is.</summary>
    private static string Id(FindingSource source, string maskedKeyPath, ConfigEntry entry, int endpointIndex)
    {
        var identity = string.Create(
            CultureInfo.InvariantCulture,
            $"{source.WorkspaceFolder}\0{source.FilePath}\0{maskedKeyPath}\0{entry.Line}\0{entry.Column}\0{endpointIndex}");
        return Convert.ToHexStringLower(SHA256.HashData(Encoding.UTF8.GetBytes(identity)).AsSpan(0, 16));
    }

    private static string NotEmpty(string text) => text.Length == 0 ? EmptyKey : text;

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
