using System.Diagnostics;
using System.Text;
using System.Text.Json;
using System.Text.Json.Nodes;
using OutboundLens.Analyzer.Tests.Shared;

namespace OutboundLens.Analyzer.IntegrationTests;

/// <summary>Runs one scan request through the published analyzer, as the host does.</summary>
internal static class ScanRunner
{
    private const string Id = "6f1c2b4e-8a1d-4a53-9a0e-2d6f0e7b9c11";

    public sealed record Scan(string Stdout, string Stderr, IReadOnlyList<string> Lines)
    {
        public IReadOnlyList<JsonObject> Notifications { get; } = [.. Lines.SkipLast(1).Select(Parse)];

        public IReadOnlyList<JsonObject> Findings => BatchItems("findings");

        public IReadOnlyList<JsonObject> SourceFindings => BatchItems("sourceFindings");

        public IReadOnlyList<JsonObject> Diagnostics => BatchItems("diagnostics");

        public IReadOnlyList<JsonObject> Applications => BatchItems("applications");

        public IReadOnlyList<JsonObject> ReviewProjects => BatchItems("reviewProjects");

        public IReadOnlyList<JsonObject> Dependencies => BatchItems("dependencies");

        public IReadOnlyList<JsonObject> Attributions => BatchItems("attributions");

        public IReadOnlyList<JsonObject> Unassigned => BatchItems("unassigned");

        public JsonObject Summary => Parse(Lines[^1])["result"]!.AsObject();

        private List<JsonObject> BatchItems(string name) =>
            [.. Notifications.Where(n => n["batch"] is not null).SelectMany(n => n["batch"]![name]?.AsArray() ?? []).Select(item => item!.AsObject())];

        private static JsonObject Parse(string line) => JsonNode.Parse(line)!.AsObject();
    }

    public const string ConfigurationMethod = "scanConfiguration";

    public const string WorkspaceMethod = "scanWorkspace";

    public static string FixtureRoot => Path.Combine(RepoPaths.Root, "tests", "fixtures", "config-discovery");

    public static string AttributionFixtureRoot => Path.Combine(RepoPaths.Root, "tests", "fixtures", "attribution");

    public static string SourceFixtureRoot => Path.Combine(RepoPaths.Root, "tests", "fixtures", "source-discovery");

    public static string ClassificationFixtureRoot => Path.Combine(RepoPaths.Root, "tests", "fixtures", "classification");

    public static Process Start(
        IReadOnlyList<string> folders,
        IReadOnlyDictionary<string, string>? environment = null,
        string method = ConfigurationMethod)
    {
        Assert.True(File.Exists(RepoPaths.PublishedAnalyzer), $"Published analyzer not found at {RepoPaths.PublishedAnalyzer}; run `npm run build` first.");
        var start = new ProcessStartInfo("dotnet")
        {
            UseShellExecute = false,
            RedirectStandardInput = true,
            RedirectStandardOutput = true,
            RedirectStandardError = true,
            StandardOutputEncoding = new UTF8Encoding(false),
            StandardErrorEncoding = new UTF8Encoding(false),
            WorkingDirectory = Path.GetDirectoryName(RepoPaths.PublishedAnalyzer)!,
        };
        start.ArgumentList.Add(RepoPaths.PublishedAnalyzer);
        foreach (var (name, value) in environment ?? new Dictionary<string, string>())
        {
            start.Environment[name] = value;
        }

        var process = Process.Start(start) ?? throw new InvalidOperationException("dotnet did not start");
        var request = JsonSerializer.Serialize(new
        {
            protocolVersion = "1.8",
            id = Id,
            method,
            @params = new { workspaceFolders = folders.Select(path => new { path }) },
        });
        process.StandardInput.BaseStream.Write(Encoding.UTF8.GetBytes(request + "\n"));
        process.StandardInput.Close();
        return process;
    }

    public static Scan Run(
        IReadOnlyList<string> folders,
        IReadOnlyDictionary<string, string>? environment = null,
        int timeoutMs = 60_000,
        string method = ConfigurationMethod)
    {
        using var process = Start(folders, environment, method);
        var stdoutTask = process.StandardOutput.ReadToEndAsync();
        var stderrTask = process.StandardError.ReadToEndAsync();
        if (!process.WaitForExit(timeoutMs))
        {
            process.Kill(entireProcessTree: true);
            throw new TimeoutException($"the scan did not finish within {timeoutMs} ms");
        }

        var stdout = stdoutTask.GetAwaiter().GetResult();
        var stderr = stderrTask.GetAwaiter().GetResult();
        Assert.True(process.ExitCode == 0, $"the analyzer exited {process.ExitCode}: {stderr}");
        return new Scan(stdout, stderr, stdout.Split('\n', StringSplitOptions.RemoveEmptyEntries));
    }
}
