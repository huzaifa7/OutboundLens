using System.Text;
using System.Text.Json;
using OutboundLens.Analyzer.Core;
using OutboundLens.Analyzer.Core.Handlers;
using OutboundLens.Analyzer.Core.Protocol;
using OutboundLens.Analyzer.Core.Scanning;
using OutboundLens.Analyzer.Tests.Shared;

namespace OutboundLens.Analyzer.UnitTests;

/// <summary>Protocol 1.1 <c>scanConfiguration</c> (specs/002-config-discovery/contracts/analyzer-scan-protocol.md).</summary>
public sealed class ScanProtocolTests
{
    private const string Id = "6f1c2b4e-8a1d-4a53-9a0e-2d6f0e7b9c11";

    private sealed class FakeScanner(Action<IScanSink>? work = null) : IConfigurationScanner
    {
        public IReadOnlyList<string>? Folders { get; private set; }

        public ScanSummary Scan(IReadOnlyList<string> workspaceFolders, IScanSink sink, CancellationToken cancellationToken)
        {
            Folders = workspaceFolders;
            work?.Invoke(sink);
            return new ScanSummary
            {
                State = "complete",
                ConfigFilesFound = 1,
                FilesAnalysed = 1,
                FilesSkipped = 0,
                FilesFailed = 0,
                FindingCount = 0,
                DiagnosticCount = 0,
                DurationMs = 5,
            };
        }
    }

    private static RequestDispatcher Dispatcher(IConfigurationScanner? scanner) =>
        new(new HealthHandler("0.1.0", "10.0.0").Handle, onUnhandled: null, scanner);

    private static string ScanRequest(string @params) =>
        $$"""{"protocolVersion":"1.1","id":"{{Id}}","method":"scanConfiguration","params":{{@params}}}""";

    private static string Folders(int count) =>
        "{\"workspaceFolders\":[" + string.Join(',', Enumerable.Range(0, count).Select(i => $"{{\"path\":\"/work/{i}\"}}")) + "]}";

    private static (AnalyzerResponse Response, List<AnalyzerNotification> Notifications) Run(RequestDispatcher dispatcher, string line)
    {
        var notifications = new List<AnalyzerNotification>();
        var response = dispatcher.Dispatch(Encoding.UTF8.GetBytes(line), notifications.Add);
        return (response, notifications);
    }

    private static ConfigurationFinding Finding(int line, string maskedValue = "***") => new()
    {
        Id = "0123456789abcdef0123456789abcdef",
        Status = "confirmed",
        Kind = "web_address",
        Label = "orders.invalid",
        MaskedValue = maskedValue,
        Location = new SourceLocation { FilePath = "appsettings.json", Line = line, Column = 1 },
        WorkspaceFolder = 0,
        ConfigKeyPath = "OrdersApi:BaseUrl",
        IsLocal = false,
        IsGitIgnored = false,
    };

    private static Diagnostic Warning() => new()
    {
        Code = "scan.file_malformed",
        Severity = "warning",
        Message = "The file is not valid JSON.",
        Source = "analyzer",
        WorkspaceFolder = 0,
    };

    [Theory]
    [InlineData("""{"workspaceFolders":[{"path":"C:\\work\\shop"}]}""", "C:\\work\\shop")]
    [InlineData("""{"workspaceFolders":[{"path":"C:/work/shop"}]}""", "C:/work/shop")]
    [InlineData("""{"workspaceFolders":[{"path":"/home/dev/shop"}]}""", "/home/dev/shop")]
    [InlineData("""{"workspaceFolders":[{"path":"\\\\server\\share"}]}""", "\\\\server\\share")]
    public void A_valid_request_passes_the_folder_paths_to_the_scanner(string @params, string expected)
    {
        var scanner = new FakeScanner();

        var (response, _) = Run(Dispatcher(scanner), ScanRequest(@params));

        Assert.Null(response.Error);
        Assert.Equal("complete", Assert.IsType<ScanSummary>(response.Result).State);
        Assert.Equal([expected], scanner.Folders);
    }

    [Fact]
    public void Fifty_folders_are_accepted()
    {
        var (response, _) = Run(Dispatcher(new FakeScanner()), ScanRequest(Folders(50)));

        Assert.Null(response.Error);
    }

    [Theory]
    [InlineData("{}")]
    [InlineData("[]")]
    [InlineData("""{"workspaceFolders":[]}""")]
    [InlineData("""{"workspaceFolders":null}""")]
    [InlineData("""{"workspaceFolders":[null]}""")]
    [InlineData("""{"workspaceFolders":[{}]}""")]
    [InlineData("""{"workspaceFolders":[{"path":""}]}""")]
    [InlineData("""{"workspaceFolders":[{"path":"relative/dir"}]}""")]
    [InlineData("""{"workspaceFolders":[{"path":"C:relative"}]}""")]
    [InlineData("""{"workspaceFolders":[{"path":"/a","extra":1}]}""")]
    [InlineData("""{"workspaceFolders":[{"path":"/a"}],"extra":1}""")]
    public void Bad_params_are_rejected_without_scanning(string @params)
    {
        var scanner = new FakeScanner();

        var (response, notifications) = Run(Dispatcher(scanner), ScanRequest(@params));

        Assert.Equal(ErrorCodes.InvalidRequest, response.Error?.Code);
        Assert.Null(scanner.Folders);
        Assert.Empty(notifications);
    }

    [Fact]
    public void Too_many_folders_or_an_overlong_path_are_rejected()
    {
        var overlong = $$"""{"workspaceFolders":[{"path":"/{{new string('a', 4096)}}"}]}""";

        Assert.Equal(ErrorCodes.InvalidRequest, Run(Dispatcher(new FakeScanner()), ScanRequest(Folders(51))).Response.Error?.Code);
        Assert.Equal(ErrorCodes.InvalidRequest, Run(Dispatcher(new FakeScanner()), ScanRequest(overlong)).Response.Error?.Code);
    }

    [Fact]
    public void Without_a_scanner_the_method_is_not_found()
    {
        var (response, _) = Run(Dispatcher(null), ScanRequest(Folders(1)));

        Assert.Equal(ErrorCodes.MethodNotFound, response.Error?.Code);
    }

    [Fact]
    public void Notifications_arrive_in_order_before_the_response_with_matching_counts()
    {
        var scanner = new FakeScanner(sink =>
        {
            sink.Add(Finding(1));
            sink.Report(new ScanProgress { DirectoriesVisited = 1, FilesAnalysed = 1, FindingsSoFar = 1 });
            sink.Add(Finding(2));
            sink.Add(Warning());
        });

        var (response, notifications) = Run(Dispatcher(scanner), ScanRequest(Folders(1)));

        Assert.Collection(
            notifications,
            n => Assert.Equal(1, Assert.Single(n.Batch!.Findings).Location.Line),
            n => Assert.Equal(1, n.Progress!.FindingsSoFar),
            n =>
            {
                Assert.Equal(2, Assert.Single(n.Batch!.Findings).Location.Line);
                Assert.Single(n.Batch.Diagnostics);
            });
        Assert.All(notifications, n => Assert.Equal(Id, n.Id));
        var summary = Assert.IsType<ScanSummary>(response.Result);
        Assert.Equal(2, summary.FindingCount);
        Assert.Equal(1, summary.DiagnosticCount);
    }

    [Fact]
    public void A_batch_holds_at_most_100_findings_and_100_diagnostics()
    {
        var scanner = new FakeScanner(sink =>
        {
            for (var i = 1; i <= 250; i++)
            {
                sink.Add(Finding(i));
                sink.Add(Warning());
            }
        });

        var (_, notifications) = Run(Dispatcher(scanner), ScanRequest(Folders(1)));

        Assert.All(notifications, n => Assert.True(n.Batch!.Findings.Count <= 100 && n.Batch.Diagnostics.Count <= 100));
        Assert.Equal(Enumerable.Range(1, 250), notifications.SelectMany(n => n.Batch!.Findings).Select(f => f.Location.Line!.Value));
        Assert.Equal(250, notifications.Sum(n => n.Batch!.Diagnostics.Count));
    }

    [Fact]
    public void Large_batches_are_split_to_stay_under_the_line_limit()
    {
        // Each character is written as a six-byte escape, so 100 of these would be far over 1 MiB.
        var large = new string('\u00e9', 1024);
        var scanner = new FakeScanner(sink =>
        {
            for (var i = 1; i <= 400; i++)
            {
                sink.Add(Finding(i, large));
            }
        });

        var (_, notifications) = Run(Dispatcher(scanner), ScanRequest(Folders(1)));

        Assert.All(notifications, n => Assert.True(ProtocolSerializer.SerializeToUtf8(n).Length <= RequestDispatcher.MaxLineBytes));
        Assert.Equal(400, notifications.Sum(n => n.Batch!.Findings.Count));
    }

    [Fact]
    public void Serialised_notifications_and_scan_responses_validate_against_their_schemas()
    {
        var scanner = new FakeScanner(sink =>
        {
            sink.Add(Finding(1));
            sink.Add(Warning());
            sink.Report(new ScanProgress { DirectoriesVisited = 1, FilesAnalysed = 1, FindingsSoFar = 1 });
        });
        var (response, notifications) = Run(Dispatcher(scanner), ScanRequest(Folders(1)));

        var lines = notifications.Select(ProtocolSerializer.SerializeToString).ToList();

        Assert.All(ContractOracle.Validate("analyzer-notification", lines), r => Assert.True(r.Valid, r.Errors));
        Assert.All(ContractOracle.Validate("analyzer-response", [ProtocolSerializer.SerializeToString(response)]), r => Assert.True(r.Valid, r.Errors));
    }

    [Fact]
    public void Every_valid_notification_example_round_trips_through_the_models()
    {
        var examples = RepoPaths.ExampleLines("valid", "analyzer-notification").ToList();

        Assert.NotEmpty(examples);
        Assert.All(examples, example =>
        {
            var model = JsonSerializer.Deserialize(example.Line, ProtocolJsonContext.Default.AnalyzerNotification);
            Assert.NotNull(model);
            var roundTripped = ProtocolSerializer.SerializeToString(model);
            Assert.True(
                System.Text.Json.Nodes.JsonNode.DeepEquals(System.Text.Json.Nodes.JsonNode.Parse(example.Line), System.Text.Json.Nodes.JsonNode.Parse(roundTripped)),
                $"{example.Name} changed in the round trip: {roundTripped}");
        });
    }

    private sealed class FakeSourceScanner(Action<IScanSink>? work = null, string state = "complete") : ISourceScanner
    {
        public IReadOnlyList<string>? Folders { get; private set; }

        public int? Budget { get; private set; }

        public ScanSummary Scan(IReadOnlyList<string> workspaceFolders, IScanSink sink, int findingBudget, CancellationToken cancellationToken)
        {
            Folders = workspaceFolders;
            Budget = findingBudget;
            work?.Invoke(sink);
            return new ScanSummary
            {
                State = state,
                ConfigFilesFound = 0,
                SourceFilesFound = 4,
                FilesAnalysed = 3,
                FilesSkipped = 1,
                FilesFailed = 2,
                FindingCount = 0,
                DiagnosticCount = 0,
                DurationMs = 7,
            };
        }
    }

    private static RequestDispatcher Dispatcher(IConfigurationScanner scanner, ISourceScanner sourceScanner) =>
        new(new HealthHandler("0.1.0", "10.0.0").Handle, onUnhandled: null, scanner, sourceScanner);

    private static string WorkspaceRequest(string @params) =>
        $$"""{"protocolVersion":"1.7","id":"{{Id}}","method":"scanWorkspace","params":{{@params}}}""";

    private static SourceFinding Source(int line, string maskedValue = "https://orders.invalid/") => new()
    {
        Id = "0123456789abcdef0123456789abcdef",
        Status = "confirmed",
        Category = "http-api",
        LiteralType = "web_address",
        Label = "orders.invalid",
        MaskedValue = maskedValue,
        PatternId = "http.baseAddress",
        Api = "HttpClient.BaseAddress",
        Location = new SourceLocation { FilePath = "Orders.cs", Line = line, Column = 1 },
        WorkspaceFolder = 0,
        IsLocal = false,
        IsGitIgnored = false,
    };

    private static Diagnostic LimitReached() => new()
    {
        Code = "scan.result_limit_reached",
        Severity = "warning",
        Message = "The scan stopped listing results at the limit.",
        Source = "analyzer",
    };

    [Fact]
    public void A_workspace_scan_runs_configuration_then_source_and_merges_the_summaries()
    {
        var config = new FakeScanner(sink => sink.Add(Finding(1)));
        var source = new FakeSourceScanner(sink =>
        {
            Assert.NotNull(config.Folders);
            sink.Add(Source(2));
            sink.Add(Source(3));
        });

        var (response, notifications) = Run(Dispatcher(config, source), WorkspaceRequest(Folders(1)));

        Assert.Equal(["/work/0"], source.Folders);
        Assert.Equal([1], notifications.SelectMany(n => n.Batch!.Findings).Select(f => f.Location.Line!.Value));
        Assert.Equal([2, 3], notifications.SelectMany(n => n.Batch!.SourceFindings ?? []).Select(f => f.Location.Line!.Value));
        var summary = Assert.IsType<ScanSummary>(response.Result);
        Assert.Equal("complete", summary.State);
        Assert.Equal(1, summary.ConfigFilesFound);
        Assert.Equal(4, summary.SourceFilesFound);
        Assert.Equal(4, summary.FilesAnalysed);
        Assert.Equal(1, summary.FilesSkipped);
        Assert.Equal(2, summary.FilesFailed);
        Assert.Equal(3, summary.FindingCount);
        Assert.Equal(12, summary.DurationMs);
    }

    [Theory]
    [InlineData(0)]
    [InlineData(3)]
    public void A_workspace_scan_says_how_many_project_files_it_found(int count)
    {
        var attributor = new FakeAttributor((_, sink) =>
        {
            if (count > 0)
            {
                sink.ProjectFiles(count);
            }
        });

        var (response, _) = Run(Dispatcher(new FakeScanner(), new FakeSourceScanner(), attributor), WorkspaceRequest(Folders(1)));

        Assert.Equal(count, Assert.IsType<ScanSummary>(response.Result).ProjectFilesFound);
    }

    [Fact]
    public void A_configuration_scan_says_nothing_about_project_files()
    {
        var (response, _) = Run(Dispatcher(new FakeScanner()), ScanRequest(Folders(1)));

        Assert.Null(Assert.IsType<ScanSummary>(response.Result).ProjectFilesFound);
    }

    [Fact]
    public void A_partial_source_scan_makes_the_whole_scan_partial()
    {
        var (response, _) = Run(Dispatcher(new FakeScanner(), new FakeSourceScanner(state: "partial")), WorkspaceRequest(Folders(1)));

        Assert.Equal("partial", Assert.IsType<ScanSummary>(response.Result).State);
    }

    [Fact]
    public void Source_progress_counts_include_what_the_configuration_scan_did()
    {
        var config = new FakeScanner(sink => sink.Add(Finding(1)));
        var source = new FakeSourceScanner(sink =>
            sink.Report(new ScanProgress { DirectoriesVisited = 5, FilesAnalysed = 2, FindingsSoFar = 0 }));

        var (_, notifications) = Run(Dispatcher(config, source), WorkspaceRequest(Folders(1)));

        var progress = Assert.Single(notifications, n => n.Progress is not null).Progress!;
        Assert.Equal(3, progress.FilesAnalysed);
        Assert.Equal(1, progress.FindingsSoFar);
    }

    [Fact]
    public void The_finding_limit_is_shared_and_reported_once()
    {
        var config = new FakeScanner(sink =>
        {
            for (var i = 1; i <= ScanLimits.MaxFindings; i++)
            {
                sink.Add(Finding(i));
            }

            sink.Add(LimitReached());
        });
        var source = new FakeSourceScanner(sink => sink.Add(LimitReached()));

        var (response, notifications) = Run(Dispatcher(config, source), WorkspaceRequest(Folders(1)));

        Assert.Equal(0, source.Budget);
        Assert.Single(notifications.SelectMany(n => n.Batch!.Diagnostics), d => d.Code == "scan.result_limit_reached");
        Assert.Equal(1, Assert.IsType<ScanSummary>(response.Result).DiagnosticCount);
    }

    [Fact]
    public void The_source_scan_gets_what_is_left_of_the_finding_limit()
    {
        var source = new FakeSourceScanner();

        Run(Dispatcher(new FakeScanner(sink => sink.Add(Finding(1))), source), WorkspaceRequest(Folders(1)));

        Assert.Equal(ScanLimits.MaxFindings - 1, source.Budget);
    }

    [Fact]
    public void A_batch_holds_at_most_100_source_findings_and_stays_under_the_line_limit()
    {
        var large = new string('\u00e9', 1024);
        var source = new FakeSourceScanner(sink =>
        {
            for (var i = 1; i <= 250; i++)
            {
                sink.Add(Source(i));
            }

            for (var i = 251; i <= 600; i++)
            {
                sink.Add(Source(i, large));
            }
        });

        var (_, notifications) = Run(Dispatcher(new FakeScanner(), source), WorkspaceRequest(Folders(1)));

        Assert.All(notifications, n => Assert.True((n.Batch!.SourceFindings?.Count ?? 0) <= 100));
        Assert.All(notifications, n => Assert.True(ProtocolSerializer.SerializeToUtf8(n).Length <= RequestDispatcher.MaxLineBytes));
        Assert.Equal(
            Enumerable.Range(1, 600),
            notifications.SelectMany(n => n.Batch!.SourceFindings ?? []).Select(f => f.Location.Line!.Value));
    }

    [Fact]
    public void A_configuration_scan_never_runs_the_source_scan_or_mentions_source()
    {
        var source = new FakeSourceScanner();

        var (response, notifications) = Run(Dispatcher(new FakeScanner(sink => sink.Add(Finding(1))), source), ScanRequest(Folders(1)));

        Assert.Null(source.Folders);
        Assert.Null(Assert.IsType<ScanSummary>(response.Result).SourceFilesFound);
        Assert.All(notifications, n => Assert.Null(n.Batch!.SourceFindings));
    }

    [Fact]
    public void A_workspace_scan_with_bad_params_or_without_a_source_scanner_does_not_run()
    {
        var source = new FakeSourceScanner();

        Assert.Equal(ErrorCodes.InvalidRequest, Run(Dispatcher(new FakeScanner(), source), WorkspaceRequest("{}")).Response.Error?.Code);
        Assert.Null(source.Folders);
        Assert.Equal(ErrorCodes.MethodNotFound, Run(Dispatcher(new FakeScanner()), WorkspaceRequest(Folders(1))).Response.Error?.Code);
    }

    [Fact]
    public void Serialised_workspace_scan_output_validates_against_its_schemas()
    {
        var source = new FakeSourceScanner(sink =>
        {
            sink.Add(Source(1));
            sink.Add(Source(2) with
            {
                Status = "unresolved",
                LiteralType = "none",
                MaskedValue = "",
                Reference = new SourceReference { Type = "expression" },
                DeclaredAt = new SourceLocation { FilePath = "Endpoints.cs", Line = 3, Column = 5 },
                ContainingType = "Orders",
                ContainingMember = "Send",
            });
        });
        var (response, notifications) = Run(Dispatcher(new FakeScanner(), source), WorkspaceRequest(Folders(1)));

        var lines = notifications.Select(ProtocolSerializer.SerializeToString).ToList();

        Assert.All(ContractOracle.Validate("analyzer-notification", lines), r => Assert.True(r.Valid, r.Errors));
        Assert.All(ContractOracle.Validate("analyzer-response", [ProtocolSerializer.SerializeToString(response)]), r => Assert.True(r.Valid, r.Errors));
    }

    private sealed class FakeAttributor(Action<ScannedFindings, IAttributionSink>? work = null, bool complete = true) : IAttributor
    {
        public ScannedFindings? Findings { get; private set; }

        public bool Attribute(IReadOnlyList<string> workspaceFolders, ScannedFindings findings, IAttributionSink sink, CancellationToken cancellationToken)
        {
            Findings = findings;
            work?.Invoke(findings, sink);
            return complete;
        }
    }

    private static RequestDispatcher Dispatcher(IConfigurationScanner scanner, ISourceScanner sourceScanner, IAttributor attributor) =>
        new(new HealthHandler("0.1.0", "10.0.0").Handle, onUnhandled: null, scanner, sourceScanner, attributor);

    private static string Hex(int value) => value.ToString("x32", System.Globalization.CultureInfo.InvariantCulture);

    private static Application App(int n) => new()
    {
        Id = Hex(n),
        Name = $"Shop.Api{n}",
        Kind = "web",
        WorkspaceFolder = 0,
        ProjectPath = $"src/Shop.Api{n}/Shop.Api{n}.csproj",
        Rule = "app.web_sdk",
    };

    private static ExternalDependency Dependency(int n) => new() { Id = Hex(n), Category = "http-api", Status = "confirmed" };

    private static AttributionRecord Link(int n) => new() { ApplicationId = Hex(1), DependencyId = Hex(n), Via = "own", FindingIds = [Hex(n)] };

    private static ReviewProject Review(int n) => new()
    {
        Id = Hex(n),
        Name = "Shop.Host",
        WorkspaceFolder = 0,
        ProjectPath = "src/Shop.Host/Shop.Host.csproj",
        Reason = "unreadable",
    };

    private static Unassigned NoOwner(int n) => new() { DependencyId = Hex(n), Status = "unattributed", Reason = "no_owning_project", FindingIds = [Hex(n)] };

    [Fact]
    public void A_workspace_scan_attributes_after_both_scans_and_gives_the_attributor_every_finding()
    {
        var source = new FakeSourceScanner(sink => sink.Add(Source(2)));
        var attributor = new FakeAttributor((_, sink) =>
        {
            sink.Add(App(1));
            sink.Add(Review(2));
            sink.Add(Dependency(3));
            sink.Add(Link(3));
            sink.Add(NoOwner(3));
        });

        var (response, notifications) = Run(Dispatcher(new FakeScanner(sink => sink.Add(Finding(1))), source, attributor), WorkspaceRequest(Folders(1)));

        Assert.Equal([1], attributor.Findings!.Configuration.Select(f => f.Location.Line!.Value));
        Assert.Equal([2], attributor.Findings.Source.Select(f => f.Location.Line!.Value));
        var batches = notifications.Where(n => n.Batch is not null).Select(n => n.Batch!).ToList();
        var lastWithFindings = batches.FindLastIndex(b => b.Findings.Count > 0 || b.SourceFindings is not null);
        var firstWithAttribution = batches.FindIndex(b => b.Applications is not null);
        Assert.True(lastWithFindings < firstWithAttribution);
        Assert.Single(batches.SelectMany(b => b.ReviewProjects ?? []));
        Assert.Single(batches.SelectMany(b => b.Dependencies ?? []));
        Assert.Single(batches.SelectMany(b => b.Attributions ?? []));
        Assert.Single(batches.SelectMany(b => b.Unassigned ?? []));
        var summary = Assert.IsType<ScanSummary>(response.Result);
        Assert.Equal(2, summary.FindingCount);
        Assert.Equal(1, summary.ApplicationCount);
        Assert.Equal("complete", summary.State);
        Assert.All(
            ContractOracle.Validate("analyzer-notification", [.. notifications.Select(ProtocolSerializer.SerializeToString)]),
            r => Assert.True(r.Valid, r.Errors));
        Assert.All(ContractOracle.Validate("analyzer-response", [ProtocolSerializer.SerializeToString(response)]), r => Assert.True(r.Valid, r.Errors));
    }

    [Fact]
    public void Attribution_batches_hold_at_most_100_of_each_record_and_stay_under_the_line_limit()
    {
        var attributor = new FakeAttributor((_, sink) =>
        {
            for (var i = 1; i <= 250; i++)
            {
                sink.Add(App(i));
            }

            for (var i = 1; i <= 250; i++)
            {
                sink.Add(Dependency(i));
            }

            for (var i = 1; i <= 250; i++)
            {
                sink.Add(Link(i) with { FindingIds = [.. Enumerable.Range(0, 100).Select(Hex)] });
                sink.Add(NoOwner(i));
                sink.Add(Review(i));
            }
        });

        var (response, notifications) = Run(Dispatcher(new FakeScanner(), new FakeSourceScanner(), attributor), WorkspaceRequest(Folders(1)));

        var batches = notifications.Where(n => n.Batch is not null).Select(n => n.Batch!).ToList();
        Assert.All(batches, b => Assert.All(
            new[] { b.Applications?.Count, b.ReviewProjects?.Count, b.Dependencies?.Count, b.Attributions?.Count, b.Unassigned?.Count },
            count => Assert.True((count ?? 0) <= 100)));
        Assert.All(notifications, n => Assert.True(ProtocolSerializer.SerializeToUtf8(n).Length <= RequestDispatcher.MaxLineBytes));
        Assert.Equal(250, batches.Sum(b => b.Applications?.Count ?? 0));
        Assert.Equal(250, batches.Sum(b => b.Attributions?.Count ?? 0));
        Assert.Equal(250, Assert.IsType<ScanSummary>(response.Result).ApplicationCount);
    }

    [Fact]
    public void Attribution_that_left_something_out_makes_the_scan_partial()
    {
        var (response, _) = Run(Dispatcher(new FakeScanner(), new FakeSourceScanner(), new FakeAttributor(complete: false)), WorkspaceRequest(Folders(1)));

        var summary = Assert.IsType<ScanSummary>(response.Result);
        Assert.Equal("partial", summary.State);
        Assert.Equal(0, summary.ApplicationCount);
    }

    [Fact]
    public void An_attribution_heartbeat_repeats_the_progress_so_far()
    {
        var source = new FakeSourceScanner(sink => sink.Report(new ScanProgress { DirectoriesVisited = 5, FilesAnalysed = 2, FindingsSoFar = 0 }));
        var attributor = new FakeAttributor((_, sink) => sink.Heartbeat());

        var (_, notifications) = Run(Dispatcher(new FakeScanner(), source, attributor), WorkspaceRequest(Folders(1)));

        var progress = notifications.Where(n => n.Progress is not null).Select(n => n.Progress!).ToList();
        Assert.Equal(2, progress.Count);
        Assert.Equal(progress[0], progress[1]);
    }

    [Fact]
    public void A_configuration_scan_does_not_attribute()
    {
        var attributor = new FakeAttributor();

        var (response, _) = Run(Dispatcher(new FakeScanner(), new FakeSourceScanner(), attributor), ScanRequest(Folders(1)));

        Assert.Null(attributor.Findings);
        Assert.Null(Assert.IsType<ScanSummary>(response.Result).ApplicationCount);
    }
}
