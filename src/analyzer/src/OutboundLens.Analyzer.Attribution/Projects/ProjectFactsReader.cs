using System.Xml.Linq;
using OutboundLens.Analyzer.Configuration.Files;

namespace OutboundLens.Analyzer.Attribution.Projects;

/// <summary>
/// Reads a project and the nearest shared files as XML (attribution rules section 1). Only the nearest file
/// of each name is read, imports are not followed and nothing is evaluated.
/// </summary>
internal static class ProjectFactsReader
{
    private static readonly string[] _includingItems = ["Compile", "Content", "None"];

    /// <param name="root">The workspace folder, above which no shared file is read.</param>
    /// <param name="relativePath">The project file, relative to the workspace folder.</param>
    public static ProjectFacts Read(string root, string relativePath)
    {
        var file = new FileInfo(Path.Combine(root, relativePath));
        if (ProjectXml.Load(file.FullName) is not { } project)
        {
            return new ProjectFacts { IsReadable = false };
        }

        var buildProps = Shared(file, root, "Directory.Build.props");
        var packagesProps = Shared(file, root, "Directory.Packages.props");
        var buildTargets = Shared(file, root, "Directory.Build.targets");

        var properties = new Dictionary<string, Setting>(StringComparer.OrdinalIgnoreCase);
        Apply(properties, buildProps);
        Apply(properties, project);

        var packages = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
        packages.UnionWith(Names(Items(project, "PackageReference")));
        packages.UnionWith(Names(Items(buildProps, "PackageReference").Where(i => !ProjectXml.IsConditional(i))));
        packages.UnionWith(Names(Items(packagesProps, "GlobalPackageReference").Where(i => !ProjectXml.IsConditional(i)))
            .Where(name => !ProjectXml.UsesProperty(name)));

        return new ProjectFacts
        {
            IsTest = TestProjectDetector.IsTestProject(file, root),
            Sdks = Sdks(project),
            Properties = properties,
            Packages = packages,
            HasImport = project.Descendants().Any(e => Is(e, "Import")),
            SharedTargetsSetOutputType = Properties(buildTargets).Any(p => Is(p, "OutputType")),
            Includes = Includes(project),
            References = References(project),
        };
    }

    /// <summary>Items that depend on a condition, a property or another item are left out.</summary>
    private static List<IncludeItem> Includes(XElement project) =>
    [
        .. _includingItems.SelectMany(name => Items(project, name))
            .Where(item => !ProjectXml.IsConditional(item))
            .Select(item => (Include: item.Attribute("Include")?.Value, Exclude: item.Attribute("Exclude")?.Value ?? string.Empty))
            .Where(item => item.Include is not null && !IsEvaluated(item.Include) && !IsEvaluated(item.Exclude))
            .Select(item => new IncludeItem(Paths(item.Include!), Paths(item.Exclude))),
    ];

    /// <summary>
    /// Uncertain references are left out, as are those to build-time tools: no output assembly, or an
    /// analyzer.
    /// </summary>
    private static List<string> References(XElement project) =>
    [
        .. Items(project, "ProjectReference")
            .Where(item => !ProjectXml.IsConditional(item)
                && !"false".Equals(Metadata(item, "ReferenceOutputAssembly"), StringComparison.OrdinalIgnoreCase)
                && !"Analyzer".Equals(Metadata(item, "OutputItemType"), StringComparison.OrdinalIgnoreCase))
            .SelectMany(item => Paths(item.Attribute("Include")?.Value ?? string.Empty))
            .Where(path => !IsEvaluated(path)),
    ];

    /// <summary>An item's metadata, written as an attribute or as a child element.</summary>
    private static string? Metadata(XElement item, string name) =>
        (item.Attribute(name)?.Value ?? item.Elements().FirstOrDefault(e => Is(e, name))?.Value)?.Trim();

    private static bool IsEvaluated(string text) => ProjectXml.UsesProperty(text) || text.Contains("@(", StringComparison.Ordinal);

    private static string[] Paths(string list) => list.Split(';', StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries);

    private static XElement? Shared(FileInfo project, string root, string name) =>
        project.Directory is { } directory && ProjectXml.NearestFile(directory, root, name) is { } found
            ? ProjectXml.Load(found.FullName)
            : null;

    /// <summary>Sets properties in document order, so a later unconditional value settles an earlier one.</summary>
    private static void Apply(Dictionary<string, Setting> properties, XElement? root)
    {
        foreach (var property in Properties(root))
        {
            properties[property.Name.LocalName] = new Setting(property.Value.Trim(), ProjectXml.IsUncertain(property));
        }
    }

    /// <summary>Every property the file sets outside a build target.</summary>
    private static IEnumerable<XElement> Properties(XElement? root) => Children(root, "PropertyGroup");

    /// <summary>Every item of a type the file declares outside a build target.</summary>
    internal static IEnumerable<XElement> Items(XElement? root, string name) => Children(root, "ItemGroup").Where(e => Is(e, name));

    private static IEnumerable<XElement> Children(XElement? root, string group) =>
        root?.Descendants()
            .Where(e => Is(e, group) && !e.Ancestors().Any(a => Is(a, "Target")))
            .Elements() ?? [];

    private static IEnumerable<string> Names(IEnumerable<XElement> items) =>
        items.Select(i => i.Attribute("Include")?.Value.Trim()).Where(n => !string.IsNullOrEmpty(n))!;

    private static HashSet<string> Sdks(XElement project)
    {
        var written = (project.Attribute("Sdk")?.Value.Split(';') ?? [])
            .Concat(project.Elements().Where(e => Is(e, "Sdk")).Select(e => e.Attribute("Name")?.Value ?? string.Empty));
        return written
            .Select(sdk => sdk.Split('/')[0].Trim())
            .Where(sdk => sdk.Length > 0)
            .ToHashSet(StringComparer.OrdinalIgnoreCase);
    }

    private static bool Is(XElement element, string name) => element.Name.LocalName.Equals(name, StringComparison.OrdinalIgnoreCase);
}
