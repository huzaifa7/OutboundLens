using System.Security.Cryptography;
using System.Text;
using OutboundLens.Analyzer.Attribution.Classification;
using OutboundLens.Analyzer.Attribution.Projects;

namespace OutboundLens.Analyzer.Attribution;

/// <summary>A C# project of a workspace folder and what it was classified as.</summary>
internal sealed record WorkspaceProject(int Folder, string RelativePath, ProjectFacts Facts, ProjectClassification Classification)
{
    private const int MaxNameLength = 200;

    public string Id { get; } = Convert.ToHexStringLower(
        SHA256.HashData(Encoding.UTF8.GetBytes($"project\0{Folder}\0{RelativePath}")).AsSpan(0, 16));

    /// <summary>The project file's name without its extension.</summary>
    public string Name { get; } = NameOf(RelativePath);

    private static string NameOf(string path)
    {
        var file = path[(path.LastIndexOf('/') + 1)..];
        var name = Path.GetFileNameWithoutExtension(file) is { Length: > 0 } stem ? stem : file;
        if (name.Length <= MaxNameLength)
        {
            return name;
        }

        // Never half of a surrogate pair.
        return name[..(char.IsHighSurrogate(name[MaxNameLength - 1]) ? MaxNameLength - 1 : MaxNameLength)];
    }
}
