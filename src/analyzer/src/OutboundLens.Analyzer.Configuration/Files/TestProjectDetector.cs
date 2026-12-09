using System.Xml;
using System.Xml.Linq;

namespace OutboundLens.Analyzer.Configuration.Files;

/// <summary>
/// Whether a project file declares a test project (research R5). The file is read as XML and never
/// evaluated, so a property set only in an imported file is not seen.
/// </summary>
internal static class TestProjectDetector
{
    private const long MaxFileBytes = 5 * 1024 * 1024;

    private static readonly string[] _projectExtensions = [".csproj", ".fsproj", ".vbproj"];

    private static readonly HashSet<string> _testPackages = new(StringComparer.OrdinalIgnoreCase)
    {
        "Microsoft.NET.Test.Sdk", "xunit", "xunit.v3", "NUnit", "MSTest.TestFramework",
    };

    public static bool IsTestProject(FileInfo file)
    {
        if (!_projectExtensions.Contains(file.Extension, StringComparer.OrdinalIgnoreCase) || file.LinkTarget is not null)
        {
            return false;
        }

        try
        {
            if (file.Length > MaxFileBytes)
            {
                return false;
            }

            var settings = new XmlReaderSettings { DtdProcessing = DtdProcessing.Prohibit, XmlResolver = null };
            using var stream = file.OpenRead();
            using var reader = XmlReader.Create(stream, settings);
            var root = XDocument.Load(reader).Root;
            return root is not null && (UsesTestSdk(root) || root.Descendants().Any(IsTestDeclaration));
        }
        catch (Exception ex) when (ex is XmlException or IOException or UnauthorizedAccessException)
        {
            return false;
        }
    }

    private static bool UsesTestSdk(XElement root) => IsTestSdk(root.Attribute("Sdk")?.Value);

    private static bool IsTestSdk(string? sdk) =>
        sdk is not null && sdk.Split(';').Any(s => s.Trim().Split('/')[0].Equals("MSTest.Sdk", StringComparison.OrdinalIgnoreCase));

    private static bool IsTestDeclaration(XElement element) => element.Name.LocalName switch
    {
        "IsTestProject" => element.Value.Trim().Equals("true", StringComparison.OrdinalIgnoreCase),
        "PackageReference" => _testPackages.Contains(element.Attribute("Include")?.Value.Trim() ?? string.Empty),
        "Sdk" => IsTestSdk(element.Attribute("Name")?.Value),
        _ => false,
    };
}
