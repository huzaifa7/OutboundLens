using System.Globalization;
using OutboundLens.Analyzer.Attribution;
using OutboundLens.Analyzer.Core.Protocol;
using OutboundLens.Analyzer.Core.Scanning;
using OutboundLens.Analyzer.UnitTests.Configuration;

namespace OutboundLens.Analyzer.UnitTests.Attribution;

/// <summary>A throwaway repository, findings placed in its files, and what attribution says about them.</summary>
internal sealed class AttributionHarness : IDisposable, IAttributionSink
{
    private readonly TempTree _tree = new();
    private readonly List<ConfigurationFinding> _configuration = [];
    private readonly List<SourceFinding> _source = [];
    private int _findings;

    public List<Application> Applications { get; } = [];

    public List<ReviewProject> Reviews { get; } = [];

    public List<ExternalDependency> Dependencies { get; } = [];

    public List<AttributionRecord> Attributions { get; } = [];

    public List<Unassigned> Unassigned { get; } = [];

    public List<Diagnostic> Diagnostics { get; } = [];

    /// <summary>What was sent, by type, in order.</summary>
    public List<string> Sent { get; } = [];

    public bool Complete { get; private set; }

    public string Root => _tree.Root;

    /// <summary>The attributor under test; replaced to change its limits.</summary>
    public Attributor Attributor { get; set; } = new();

    /// <summary>Several workspace folders, relative to the temporary root; by default the root alone.</summary>
    public IReadOnlyList<string> Folders { get; set; } = [string.Empty];

    public static string Project(string sdk = "Microsoft.NET.Sdk", string properties = "", string items = "") =>
        $"<Project Sdk=\"{sdk}\"><PropertyGroup>{properties}</PropertyGroup><ItemGroup>{items}</ItemGroup></Project>";

    public AttributionHarness File(string path, string content = "")
    {
        _tree.Add(path, content);
        return this;
    }

    /// <summary>A web application whose project file is <c>folder/Name.csproj</c>.</summary>
    public AttributionHarness Web(string folder, string items = "") => Add(folder, Project("Microsoft.NET.Sdk.Web", items: items));

    public AttributionHarness Library(string folder, string items = "") => Add(folder, Project(items: items));

    public AttributionHarness Tool(string folder, string items = "") =>
        Add(folder, Project(properties: "<OutputType>Exe</OutputType><PackAsTool>true</PackAsTool>", items: items));

    /// <summary>A project whose output type is conditional.</summary>
    public AttributionHarness Undecided(string folder, string items = "") =>
        Add(folder, Project(properties: "<OutputType Condition=\"false\">Exe</OutputType>", items: items));

    public AttributionHarness Add(string folder, string content)
    {
        var name = folder[(folder.LastIndexOf('/') + 1)..];
        return File($"{folder}/{name}.csproj", content);
    }

    public static string Reference(string path) => $"<ProjectReference Include=\"{path}\"/>";

    public static string Include(string path) => $"<Compile Include=\"{path}\"/>";

    private string NextId() => (++_findings).ToString("x32", CultureInfo.InvariantCulture);

    /// <summary>A source finding in a file; returns its id.</summary>
    public string Source(string file, string url = "https://a.invalid/", string? unresolved = null, int folder = 0)
    {
        var id = NextId();
        var key = url.TrimEnd('/');
        _source.Add(new SourceFinding
        {
            Id = id,
            GroupKey = unresolved is null ? Hash("group " + key) : Hash("group " + unresolved),
            Status = unresolved is null ? "confirmed" : "unresolved",
            Category = "http-api",
            LiteralType = unresolved is null ? "web_address" : "none",
            Label = unresolved ?? "a.invalid",
            MaskedValue = unresolved is null ? url : string.Empty,
            PatternId = "http.get",
            Api = "HttpClient.GetAsync",
            Location = new SourceLocation { FilePath = file, Line = _findings, Column = 1 },
            WorkspaceFolder = folder,
            IsLocal = false,
            IsGitIgnored = false,
            Reference = unresolved is null ? null : new SourceReference { Type = "environment_variable", Name = unresolved },
        });
        return id;
    }

    /// <summary>A configuration finding in a file; returns its id.</summary>
    public string Setting(
        string file,
        string value = "https://a.invalid/",
        string kind = "web_address",
        string status = "confirmed",
        IReadOnlyList<ConfigurationReference>? references = null,
        int folder = 0)
    {
        var id = NextId();
        _configuration.Add(new ConfigurationFinding
        {
            Id = id,
            Status = status,
            Kind = kind,
            Label = "a",
            MaskedValue = value,
            Location = new SourceLocation { FilePath = file, Line = _findings, Column = 1 },
            WorkspaceFolder = folder,
            ConfigKeyPath = "A:B",
            IsLocal = false,
            IsGitIgnored = false,
            References = references,
        });
        return id;
    }

    private static string Hash(string text) =>
        Convert.ToHexStringLower(System.Security.Cryptography.SHA256.HashData(System.Text.Encoding.UTF8.GetBytes(text)).AsSpan(0, 16));

    public AttributionHarness Run()
    {
        var folders = Folders.Select(f => Path.Combine(_tree.Root, f)).ToList();
        Complete = Attributor.Attribute(folders, new ScannedFindings(_configuration, _source), this, TestContext.Current.CancellationToken);
        return this;
    }

    private string AppName(string id) => Applications.Single(a => a.Id == id).Name;

    /// <summary>"App via [library]" for each relationship holding the finding, sorted.</summary>
    public IReadOnlyList<string> OwnersOf(string findingId) =>
    [
        .. Attributions.Where(a => a.FindingIds.Contains(findingId))
            .Select(a => $"{AppName(a.ApplicationId)} {a.Via}{(a.Library is null ? string.Empty : " " + a.Library)}")
            .Order(StringComparer.Ordinal),
    ];

    /// <summary>"status reason [project]" of the finding, or null if it is not unassigned.</summary>
    public string? UnassignedAs(string findingId) =>
        Unassigned.Where(u => u.FindingIds.Contains(findingId))
            .Select(u => $"{u.Status} {u.Reason}{(u.Project is null ? string.Empty : " " + u.Project)}")
            .SingleOrDefault();

    public IReadOnlyList<string> DependenciesOf(string findingId) =>
    [
        .. Attributions.Where(a => a.FindingIds.Contains(findingId)).Select(a => a.DependencyId)
            .Concat(Unassigned.Where(u => u.FindingIds.Contains(findingId)).Select(u => u.DependencyId))
            .Distinct(),
    ];

    public void Dispose() => _tree.Dispose();

    void IAttributionSink.Heartbeat()
    {
    }

    void IAttributionSink.Add(Application application)
    {
        Applications.Add(application);
        Sent.Add("application");
    }

    void IAttributionSink.Add(ReviewProject project)
    {
        Reviews.Add(project);
        Sent.Add("review");
    }

    void IAttributionSink.Add(ExternalDependency dependency)
    {
        Dependencies.Add(dependency);
        Sent.Add("dependency");
    }

    void IAttributionSink.Add(AttributionRecord attribution)
    {
        Attributions.Add(attribution);
        Sent.Add("attribution");
    }

    void IAttributionSink.Add(Unassigned unassigned)
    {
        Unassigned.Add(unassigned);
        Sent.Add("unassigned");
    }

    void IAttributionSink.Add(Diagnostic diagnostic) => Diagnostics.Add(diagnostic);
}
