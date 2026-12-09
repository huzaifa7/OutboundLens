using System.Text;

namespace OutboundLens.Analyzer.UnitTests.Configuration;

/// <summary>A throwaway directory tree for tests that need real files.</summary>
internal sealed class TempTree : IDisposable
{
    public TempTree() => Root = Directory.CreateTempSubdirectory("outboundlens-").FullName;

    public string Root { get; }

    public string Add(string relativePath, string content = "{}") => Add(relativePath, Encoding.UTF8.GetBytes(content));

    public string Add(string relativePath, byte[] content)
    {
        var path = Path.Combine(Root, relativePath);
        Directory.CreateDirectory(Path.GetDirectoryName(path)!);
        File.WriteAllBytes(path, content);
        return path;
    }

    public void Dispose()
    {
        // Links are removed first: recursive deletion fails on Windows junctions.
        RemoveDirectoryLinks(new DirectoryInfo(Root));
        Directory.Delete(Root, recursive: true);
    }

    private static void RemoveDirectoryLinks(DirectoryInfo directory)
    {
        foreach (var child in directory.GetDirectories())
        {
            if (child.LinkTarget is null)
            {
                RemoveDirectoryLinks(child);
            }
            else
            {
                child.Delete();
            }
        }
    }
}
