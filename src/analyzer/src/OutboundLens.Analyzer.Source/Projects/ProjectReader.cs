using System.Xml;
using System.Xml.Linq;
using OutboundLens.Analyzer.Configuration.Files;

namespace OutboundLens.Analyzer.Source.Projects;

/// <summary>
/// Reads project files as XML (research R4). Nothing is evaluated: conditions, property expansion and
/// wildcards are not followed, and a file that cannot be read declares nothing.
/// </summary>
internal static class ProjectReader
{
    private const long MaxFileBytes = 5 * 1024 * 1024;

    private const string DirectoryProps = "Directory.Build.props";

    private static readonly string[] _baseUsings =
    [
        "System", "System.Collections.Generic", "System.IO", "System.Linq", "System.Net.Http", "System.Threading", "System.Threading.Tasks",
    ];

    private static readonly string[] _hostingUsings =
    [
        "Microsoft.Extensions.Configuration", "Microsoft.Extensions.DependencyInjection", "Microsoft.Extensions.Hosting", "Microsoft.Extensions.Logging",
    ];

    private static readonly string[] _webUsings =
    [
        "System.Net.Http.Json", "Microsoft.AspNetCore.Builder", "Microsoft.AspNetCore.Hosting", "Microsoft.AspNetCore.Http", "Microsoft.AspNetCore.Routing",
        .. _hostingUsings,
    ];

    /// <summary>
    /// The projects of one workspace folder, in path order, followed by one for the files that belong to none.
    /// </summary>
    /// <param name="root">The workspace folder.</param>
    /// <param name="relativePaths">The project files, <c>Directory.Build.props</c> files and C# files the walk found.</param>
    public static IReadOnlyList<ProjectModel> Read(string root, IEnumerable<string> relativePaths)
    {
        var sources = new HashSet<string>(StringComparer.Ordinal);
        var projects = new List<string>();
        var props = new Dictionary<string, string>(StringComparer.Ordinal);
        foreach (var path in relativePaths)
        {
            if (path.EndsWith(".cs", StringComparison.OrdinalIgnoreCase))
            {
                sources.Add(path);
            }
            else if (path.EndsWith(".csproj", StringComparison.OrdinalIgnoreCase))
            {
                projects.Add(path);
            }
            else if (FileName(path).Equals(DirectoryProps, StringComparison.OrdinalIgnoreCase))
            {
                props[Folder(path)] = path;
            }
        }

        projects.Sort(StringComparer.Ordinal);
        var isTest = projects.ToDictionary(p => p, p => TestProjectDetector.IsTestProject(new FileInfo(Full(root, p))), StringComparer.Ordinal);

        // With several projects in one folder, the first that is not a test project owns the files.
        var owners = projects
            .GroupBy(Folder, StringComparer.Ordinal)
            .ToDictionary(g => g.Key, g => g.OrderBy(p => isTest[p]).First(), StringComparer.Ordinal);

        var owned = projects.ToDictionary(p => p, _ => new List<string>(), StringComparer.Ordinal);
        var loose = new List<string>();
        foreach (var source in sources.Order(StringComparer.Ordinal))
        {
            var owner = Nearest(owners, Folder(source));
            (owner is null ? loose : owned[owner]).Add(source);
        }

        var models = new List<ProjectModel>(projects.Count + 1);
        foreach (var project in projects)
        {
            var propsPath = Nearest(props, Folder(project));
            var inherited = propsPath is null ? null : Load(root, propsPath);
            models.Add(Model(project, owned[project], Load(root, project), inherited, sources, projects) with
            {
                IsTest = isTest[project],
            });
        }

        if (loose.Count > 0)
        {
            models.Add(new ProjectModel { Files = loose });
        }

        return models;
    }

    private static ProjectModel Model(
        string path,
        IReadOnlyList<string> files,
        XElement? project,
        XElement? inherited,
        HashSet<string> sources,
        List<string> projects)
    {
        var namespaces = new HashSet<string>(StringComparer.Ordinal);
        if (project is null)
        {
            return new ProjectModel { ProjectPath = path, Files = files };
        }

        var implicitUsings = Property(project, "ImplicitUsings") ?? Property(inherited, "ImplicitUsings");
        if (implicitUsings is not null
            && (implicitUsings.Equals("enable", StringComparison.OrdinalIgnoreCase) || implicitUsings.Equals("true", StringComparison.OrdinalIgnoreCase)))
        {
            namespaces.UnionWith(_baseUsings);
            namespaces.UnionWith(SdkUsings(project));
        }

        foreach (var item in Items(inherited, "Using").Concat(Items(project, "Using")))
        {
            if (item.Attribute("Include")?.Value.Trim() is { Length: > 0 } name
                && item.Attribute("Alias") is null
                && !string.Equals(item.Attribute("Static")?.Value.Trim(), "true", StringComparison.OrdinalIgnoreCase))
            {
                namespaces.Add(name);
            }
        }

        var folder = Folder(path);
        var references = Includes(project, "ProjectReference", folder)
            .Where(r => projects.Contains(r, StringComparer.OrdinalIgnoreCase))
            .Select(r => projects.First(p => p.Equals(r, StringComparison.OrdinalIgnoreCase)))
            .Distinct(StringComparer.Ordinal)
            .ToList();
        var included = Includes(project, "Compile", folder)
            .Where(sources.Contains)
            .Distinct(StringComparer.Ordinal)
            .Order(StringComparer.Ordinal)
            .ToList();

        return new ProjectModel
        {
            ProjectPath = path,
            Files = files,
            IncludedFiles = included,
            ImportedNamespaces = namespaces,
            References = references,
        };
    }

    private static string[] SdkUsings(XElement project)
    {
        var sdk = project.Attribute("Sdk")?.Value.Split('/')[0].Trim();
        return sdk?.ToUpperInvariant() switch
        {
            "MICROSOFT.NET.SDK.WEB" => _webUsings,
            "MICROSOFT.NET.SDK.WORKER" => _hostingUsings,
            _ => [],
        };
    }

    private static string? Property(XElement? root, string name) =>
        root?.Elements().Where(e => e.Name.LocalName == "PropertyGroup")
            .Elements().LastOrDefault(e => e.Name.LocalName == name)?.Value.Trim();

    private static IEnumerable<XElement> Items(XElement? root, string name) =>
        root?.Elements().Where(e => e.Name.LocalName == "ItemGroup").Elements().Where(e => e.Name.LocalName == name) ?? [];

    /// <summary>The literal paths of an item type that stay inside the workspace folder.</summary>
    private static IEnumerable<string> Includes(XElement project, string itemName, string folder) =>
        Items(project, itemName)
            .SelectMany(item => (item.Attribute("Include")?.Value ?? string.Empty).Split(';'))
            .Select(include => Resolve(folder, include.Trim()))
            .OfType<string>();

    /// <summary>A literal relative path from <paramref name="folder"/>, or null if it is anything else.</summary>
    private static string? Resolve(string folder, string include)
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

    /// <summary>The root element, or null if the file cannot be read as XML without a DTD.</summary>
    private static XElement? Load(string root, string path)
    {
        try
        {
            var file = new FileInfo(Full(root, path));
            if (file.Length > MaxFileBytes)
            {
                return null;
            }

            var settings = new XmlReaderSettings { DtdProcessing = DtdProcessing.Prohibit, XmlResolver = null };
            using var stream = file.OpenRead();
            using var reader = XmlReader.Create(stream, settings);
            return XDocument.Load(reader).Root;
        }
        catch (Exception ex) when (ex is XmlException or IOException or UnauthorizedAccessException)
        {
            return null;
        }
    }

    /// <summary>The value registered for <paramref name="folder"/> or its closest ancestor.</summary>
    private static string? Nearest(Dictionary<string, string> byFolder, string folder)
    {
        while (true)
        {
            if (byFolder.TryGetValue(folder, out var found))
            {
                return found;
            }

            if (folder.Length == 0)
            {
                return null;
            }

            folder = Folder(folder);
        }
    }

    private static string Folder(string path)
    {
        var slash = path.LastIndexOf('/');
        return slash < 0 ? string.Empty : path[..slash];
    }

    private static string FileName(string path) => path[(path.LastIndexOf('/') + 1)..];

    private static string Full(string root, string relativePath) => Path.Combine(root, relativePath);
}
