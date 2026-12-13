using OutboundLens.Analyzer.Attribution.Projects;

namespace OutboundLens.Analyzer.Attribution.Classification;

/// <summary>The declarations the classification rules look for (research R10).</summary>
internal static class Signals
{
    private static readonly string[] _automationPackages = ["BenchmarkDotNet", "Nuke.Common", "Cake.Frosting", "Bullseye"];

    private static readonly string[] _functionsPackages = ["Microsoft.NET.Sdk.Functions", "Microsoft.Azure.Functions.Worker.Sdk"];

    private static readonly string[] _toolSettings = ["IsRoslynComponent", "PackAsTool", "IsAspireHost"];

    private static readonly string[] _desktopSettings = ["UseWPF", "UseWindowsForms", "UseMaui"];

    private static readonly string[] _webSdks = ["Microsoft.NET.Sdk.Web", "Microsoft.NET.Sdk.BlazorWebAssembly"];

    private const string WorkerSdk = "Microsoft.NET.Sdk.Worker";

    private const string OrchestrationPackage = "Aspire.Hosting.AppHost";

    private const string OrchestrationSdk = "Aspire.AppHost.Sdk";

    private const string FunctionsWorkerPackage = "Microsoft.Azure.Functions.Worker";

    private const string LegacyWebProjectType = "{349c5851-65df-11da-9384-00065b232349b}";

    /// <summary>The properties, packages and SDKs the documentation names, read by its check.</summary>
    internal static IReadOnlyList<string> NamedDeclarations =>
        [.. _toolSettings, OrchestrationPackage, OrchestrationSdk, .. _automationPackages, .. _functionsPackages, FunctionsWorkerPackage, "AzureFunctionsVersion", "OutputType"];

    public static bool IsCompilerComponent(ProjectFacts facts) => IsTrue(facts, "IsRoslynComponent");

    public static bool IsPackagedTool(ProjectFacts facts) => IsTrue(facts, "PackAsTool");

    public static bool IsOrchestrationHost(ProjectFacts facts) =>
        IsTrue(facts, "IsAspireHost") || facts.Packages.Contains(OrchestrationPackage) || facts.Sdks.Contains(OrchestrationSdk);

    public static bool IsAutomation(ProjectFacts facts) => _automationPackages.Any(facts.Packages.Contains);

    public static bool HasUncertainToolSetting(ProjectFacts facts) => _toolSettings.Any(name => IsUncertain(facts, name));

    public static bool IsUncertain(ProjectFacts facts, string property) => facts.Property(property) is { IsUncertain: true };

    /// <summary>The declared output type, or null if there is none.</summary>
    public static string? OutputType(ProjectFacts facts) => facts.Property("OutputType") is { Value.Length: > 0 } setting ? setting.Value : null;

    public static bool Produces(ProjectFacts facts, string outputType) =>
        string.Equals(OutputType(facts), outputType, StringComparison.OrdinalIgnoreCase);

    /// <summary>The worker package alone is not enough: shared libraries reference it too.</summary>
    public static bool IsFunctionsApp(ProjectFacts facts) =>
        facts.Property("AzureFunctionsVersion") is { IsUncertain: false, Value.Length: > 0 }
        || _functionsPackages.Any(facts.Packages.Contains)
        || (facts.Packages.Contains(FunctionsWorkerPackage) && (Produces(facts, "Exe") || Produces(facts, "WinExe")));

    public static bool UsesWebSdk(ProjectFacts facts) => _webSdks.Any(facts.Sdks.Contains);

    public static bool UsesWorkerSdk(ProjectFacts facts) => facts.Sdks.Contains(WorkerSdk);

    public static bool IsLegacyWebProject(ProjectFacts facts) =>
        facts.Sdks.Count == 0
        && facts.Property("ProjectTypeGuids")?.Value.Contains(LegacyWebProjectType, StringComparison.OrdinalIgnoreCase) == true;

    public static bool UsesDesktopFramework(ProjectFacts facts) => _desktopSettings.Any(name => IsTrue(facts, name));

    /// <summary>Whether declaring no output type means a library.</summary>
    public static bool IsLibraryByDefault(ProjectFacts facts) =>
        facts.Sdks.Count == 0 || facts.Sdks.Contains("Microsoft.NET.Sdk") || facts.Sdks.Contains("Microsoft.NET.Sdk.Razor");

    private static bool IsTrue(ProjectFacts facts, string property) =>
        facts.Property(property) is { IsUncertain: false } setting && setting.Value.Equals("true", StringComparison.OrdinalIgnoreCase);
}
