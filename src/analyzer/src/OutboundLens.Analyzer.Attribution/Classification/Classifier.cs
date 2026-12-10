using OutboundLens.Analyzer.Attribution.Projects;

namespace OutboundLens.Analyzer.Attribution.Classification;

/// <summary>
/// The ordered table of attribution rules section 2: the first row that matches decides. Project and folder
/// names are never looked at.
/// </summary>
internal static class Classifier
{
    public static ProjectClassification Classify(ProjectFacts facts)
    {
        if (!facts.IsReadable)
        {
            return Review("review.unreadable", "unreadable");
        }

        if (facts.IsTest)
        {
            return new(ProjectCategory.Test, "test");
        }

        if (Signals.IsCompilerComponent(facts))
        {
            return Tool("tool.compiler");
        }

        if (Signals.IsPackagedTool(facts))
        {
            return Tool("tool.packaged");
        }

        if (Signals.IsOrchestrationHost(facts))
        {
            return Tool("tool.orchestration");
        }

        if (Signals.IsAutomation(facts))
        {
            return Tool("tool.automation");
        }

        if (Signals.HasUncertainToolSetting(facts))
        {
            return Review("review.tool_setting", "conditional_tool_setting");
        }

        if (Signals.IsUncertain(facts, "OutputType"))
        {
            return Review("review.output_type", "conditional_output_type");
        }

        var functions = Signals.IsFunctionsApp(facts);
        if (!functions && Signals.IsUncertain(facts, "AzureFunctionsVersion"))
        {
            return Review("review.functions_setting", "conditional_functions_setting");
        }

        if (functions)
        {
            return App("app.functions", "azure-functions");
        }

        var library = Signals.Produces(facts, "Library");
        if (library && (Signals.UsesWebSdk(facts) || Signals.UsesWorkerSdk(facts)))
        {
            return Review("review.sdk_conflict", "sdk_conflicts_with_output");
        }

        if (Signals.UsesWebSdk(facts))
        {
            return App("app.web_sdk", "web");
        }

        if (Signals.UsesWorkerSdk(facts))
        {
            return App("app.worker_sdk", "worker");
        }

        if (Signals.IsLegacyWebProject(facts))
        {
            return Review("review.legacy_web", "legacy_web_project");
        }

        if (Signals.Produces(facts, "WinExe"))
        {
            return App("app.windowed", "desktop");
        }

        if (Signals.Produces(facts, "Exe"))
        {
            return Signals.UsesDesktopFramework(facts) ? App("app.desktop_ui", "desktop") : App("app.exe", "console");
        }

        if (library)
        {
            return new(ProjectCategory.Library, "library.declared");
        }

        if (Signals.OutputType(facts) is null)
        {
            if (facts.HasImport || facts.SharedTargetsSetOutputType)
            {
                return Review("review.output_not_read", "output_type_not_read");
            }

            if (Signals.IsLibraryByDefault(facts))
            {
                return new(ProjectCategory.Library, "library.default");
            }
        }

        return Review("review.unknown", "unknown_project_type");
    }

    private static ProjectClassification App(string rule, string kind) => new(ProjectCategory.Application, rule) { Kind = kind };

    private static ProjectClassification Tool(string rule) => new(ProjectCategory.Tooling, rule);

    private static ProjectClassification Review(string rule, string reason) => new(ProjectCategory.NeedsReview, rule) { ReviewReason = reason };
}
