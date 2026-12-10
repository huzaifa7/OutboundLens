using System.Xml;
using System.Xml.Linq;

namespace OutboundLens.Analyzer.Configuration.Files;

/// <summary>
/// Reads project and shared build files as XML (F2 research R4, F3 research R2). Nothing is evaluated: a
/// file that cannot be read declares nothing, and only literal paths are followed.
/// </summary>
internal static class ProjectXml
{
    private const long MaxFileBytes = 5 * 1024 * 1024;

    /// <summary>
    /// The most levels of elements, as for configuration files. Conditions are looked for in every element
    /// around another, so the cost of reading a file grows with the square of its depth.
    /// </summary>
    private const int MaxDepth = 64;

    /// <summary>
    /// The root element, or null if the file cannot be read as XML without a DTD, is over 5 MB or is nested
    /// more than 64 levels deep.
    /// </summary>
    public static XElement? Load(string fullPath)
    {
        try
        {
            var file = new FileInfo(fullPath);
            if (file.Length > MaxFileBytes)
            {
                return null;
            }

            var settings = new XmlReaderSettings { DtdProcessing = DtdProcessing.Prohibit, XmlResolver = null };
            using var stream = file.OpenRead();
            using (var depth = XmlReader.Create(stream, settings))
            {
                while (depth.Read())
                {
                    if (depth.NodeType == XmlNodeType.Element && depth.Depth >= MaxDepth)
                    {
                        return null;
                    }
                }
            }

            stream.Position = 0;
            using var reader = XmlReader.Create(stream, settings);
            return XDocument.Load(reader).Root;
        }
        catch (Exception ex) when (ex is XmlException or IOException or UnauthorizedAccessException)
        {
            return null;
        }
    }

    /// <summary>Whether an element or one around it applies only under a condition.</summary>
    public static bool IsConditional(XElement element) =>
        element.AncestorsAndSelf().Any(e => e.Attribute("Condition") is not null || e.Name.LocalName == "Choose");

    /// <summary>
    /// Whether what an element says depends on something that is not evaluated: it applies only under a
    /// condition, or its value uses a property.
    /// </summary>
    public static bool IsUncertain(XElement element) => IsConditional(element) || UsesProperty(element.Value);

    /// <summary>Whether text refers to a property, whose value is not known.</summary>
    public static bool UsesProperty(string value) => value.Contains("$(", StringComparison.Ordinal);

    /// <summary>
    /// The file of a name in a folder or the closest folder above it, looking no higher than
    /// <paramref name="root"/>. Links are not followed.
    /// </summary>
    public static FileInfo? NearestFile(DirectoryInfo from, string root, string name)
    {
        var top = Path.TrimEndingDirectorySeparator(Path.GetFullPath(root));
        var comparison = OperatingSystem.IsWindows() ? StringComparison.OrdinalIgnoreCase : StringComparison.Ordinal;
        for (var directory = from; directory is not null; directory = directory.Parent)
        {
            try
            {
                var found = directory.EnumerateFiles()
                    .FirstOrDefault(f => f.Name.Equals(name, StringComparison.OrdinalIgnoreCase) && f.LinkTarget is null);
                if (found is not null)
                {
                    return found;
                }
            }
            catch (Exception ex) when (ex is IOException or UnauthorizedAccessException)
            {
                return null;
            }

            if (string.Equals(Path.TrimEndingDirectorySeparator(directory.FullName), top, comparison))
            {
                break;
            }
        }

        return null;
    }

    /// <summary>A literal relative path from <paramref name="folder"/> that stays inside the root, or null if it is anything else.</summary>
    public static string? Resolve(string folder, string include)
    {
        var path = include.Replace('\\', '/');
        if (path.Length == 0
            || path[0] == '/'
            || path.Contains(':', StringComparison.Ordinal)
            || path.AsSpan().IndexOfAny("*?%") >= 0
            || path.Contains("$(", StringComparison.Ordinal)
            || path.Contains("@(", StringComparison.Ordinal))
        {
            return null;
        }

        var segments = new List<string>(folder.Length == 0 ? [] : folder.Split('/'));
        foreach (var segment in path.Split('/'))
        {
            if (segment == "..")
            {
                if (segments.Count == 0)
                {
                    return null;
                }

                segments.RemoveAt(segments.Count - 1);
            }
            else if (segment is not ("" or "."))
            {
                segments.Add(segment);
            }
        }

        return segments.Count == 0 ? null : string.Join('/', segments);
    }
}
