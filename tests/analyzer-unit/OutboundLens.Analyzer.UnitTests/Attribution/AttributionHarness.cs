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

    /// <summary>Cancelled as soon as an application is sent, which is before anything is grouped.</summary>
    public CancellationTokenSource? CancelOnApplication { get; set; }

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
    /// <param name="unresolved">The name it reads its destination from, which makes it unresolved.</param>
    public string Source(string file, string url = "https://a.invalid/", string? unresolved = null, int folder = 0)
    {
        var reference = unresolved is null ? null : new SourceReference { Type = "environment_variable", Name = unresolved };
        return Code(file, unresolved is null ? url : null, reference, folder: folder);
    }

    /// <summary>Source code that reads its destination from a configuration key.</summary>
    public string Reads(string file, string? key, string category = "http-api") =>
        Code(file, null, new SourceReference { Type = "configuration_key", Name = key }, category);

    /// <summary>A source finding, resolved if it states a value and otherwise as its reference says.</summary>
    public string Code(
        string file,
        string? value,
        SourceReference? reference = null,
        string category = "http-api",
        string? status = null,
        string? type = "Client",
        string? member = "Run",
        string pattern = "http.request",
        int folder = 0,
        string literalType = "web_address",
        string api = "HttpClient.GetAsync")
    {
        var id = NextId();
        _source.Add(new SourceFinding
        {
            Id = id,
            Status = status ?? (value is null ? "unresolved" : "confirmed"),
            Category = category,
            LiteralType = value is null ? "none" : literalType,
            Label = reference?.Name ?? "a.invalid",
            MaskedValue = value ?? string.Empty,
            PatternId = pattern,
            Api = api,
            Location = new SourceLocation { FilePath = file, Line = _findings, Column = 1 },
            WorkspaceFolder = folder,
            ContainingType = type,
            ContainingMember = member,
            IsLocal = false,
            IsGitIgnored = false,
            Reference = reference,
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
        int folder = 0,
        string key = "A:B")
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
            ConfigKeyPath = key,
            IsLocal = false,
            IsGitIgnored = false,
            References = references,
        });
        return id;
    }

    public ExternalDependency Dependency(string id) => Dependencies.Single(d => d.Id == id);

    public AttributionHarness Run()
    {
        var folders = Folders.Select(f => Path.Combine(_tree.Root, f)).ToList();
        var cancellation = CancelOnApplication?.Token ?? TestContext.Current.CancellationToken;
        Complete = Attributor.Attribute(folders, new ScannedFindings(_configuration, _source), this, cancellation);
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

    void IAttributionSink.ProjectFiles(int count)
    {
    }

    void IAttributionSink.Add(Application application)
    {
        Applications.Add(application);
        Sent.Add("application");
        CancelOnApplication?.Cancel();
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
