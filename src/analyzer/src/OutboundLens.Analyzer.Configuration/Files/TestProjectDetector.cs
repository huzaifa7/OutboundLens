using System.Xml.Linq;

namespace OutboundLens.Analyzer.Configuration.Files;

/// <summary>
/// Whether a project is a test project (F1 research R5, F3 research R11): from what its own file declares,
/// and the test packages it receives without a condition from the nearest shared files. Files are read as
/// XML and never evaluated, so a property set only in an imported file is not seen.
/// </summary>
internal static class TestProjectDetector
{
    private const string LegacyTestProjectType = "{3AC096D0-A1C2-E12C-1390-A8335801FDAB}";

    private static readonly string[] _projectExtensions = [".csproj", ".fsproj", ".vbproj"];

    private static readonly HashSet<string> _testPackages = new(StringComparer.OrdinalIgnoreCase)
    {
        "Microsoft.NET.Test.Sdk", "xunit", "xunit.v3", "NUnit", "MSTest.TestFramework",
    };

    /// <summary>Read by the documentation check.</summary>
    internal static IReadOnlyCollection<string> TestPackages => _testPackages;

    /// <param name="file">A project file.</param>
    /// <param name="workspaceRoot">Shared files are looked for no higher than this folder.</param>
    public static bool IsTestProject(FileInfo file, string workspaceRoot)
    {
        if (!_projectExtensions.Contains(file.Extension, StringComparer.OrdinalIgnoreCase) || file.LinkTarget is not null)
        {
            return false;
        }

        if (ProjectXml.Load(file.FullName) is not { } root)
        {
            return false;
        }

        return IsTestSdk(root.Attribute("Sdk")?.Value)
            || root.Descendants().Any(IsTestDeclaration)
            || SharedItems(file, workspaceRoot, "Directory.Build.props", "PackageReference").Any(IsCertainTestPackage)
            || SharedItems(file, workspaceRoot, "Directory.Packages.props", "GlobalPackageReference").Any(IsCertainTestPackage);
    }

    private static IEnumerable<XElement> SharedItems(FileInfo project, string workspaceRoot, string fileName, string itemName) =>
        project.Directory is { } directory
        && ProjectXml.NearestFile(directory, workspaceRoot, fileName) is { } shared
        && ProjectXml.Load(shared.FullName) is { } root
            ? root.Descendants().Where(e => e.Name.LocalName == itemName)
            : [];

    private static bool IsTestSdk(string? sdk) =>
        sdk is not null && sdk.Split(';').Any(s => s.Trim().Split('/')[0].Equals("MSTest.Sdk", StringComparison.OrdinalIgnoreCase));

    private static bool IsTestPackage(XElement item) => _testPackages.Contains(item.Attribute("Include")?.Value.Trim() ?? string.Empty);

    /// <summary>A shared file often adds test packages only to some projects, so a conditional one says nothing.</summary>
    private static bool IsCertainTestPackage(XElement item) => IsTestPackage(item) && !ProjectXml.IsConditional(item);

    private static bool IsTestDeclaration(XElement element) => element.Name.LocalName switch
    {
        "IsTestProject" => element.Value.Trim().Equals("true", StringComparison.OrdinalIgnoreCase),
        "PackageReference" => IsTestPackage(element),
        "ProjectTypeGuids" => element.Value.Contains(LegacyTestProjectType, StringComparison.OrdinalIgnoreCase),
        "Sdk" => IsTestSdk(element.Attribute("Name")?.Value),
        _ => false,
    };
}
