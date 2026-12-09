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
}
