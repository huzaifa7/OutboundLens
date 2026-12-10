using System.Text;
using System.Text.Json;
using System.Text.Json.Nodes;
using OutboundLens.Analyzer.Core;
using OutboundLens.Analyzer.Core.Handlers;
using OutboundLens.Analyzer.Core.Protocol;
using OutboundLens.Analyzer.Core.Scanning;
using OutboundLens.Analyzer.Source;
using OutboundLens.Analyzer.Tests.Shared;

namespace OutboundLens.Analyzer.UnitTests;

/// <summary>
/// Holds the C# models to the shared conformance examples (contracts/analyzer-protocol.md, Conformance).
/// Schema validity is judged by the generated TypeScript validators via <see cref="ContractOracle"/>.
/// </summary>
public sealed class ContractExamplesTests
{
    private static readonly string[] _rejectionCodes = [ErrorCodes.ParseError, ErrorCodes.InvalidRequest, ErrorCodes.MethodNotFound];

    private static readonly RequestDispatcher _dispatcher = new(new HealthHandler("0.1.0", Environment.Version.ToString()).Handle, onUnhandled: null, new EmptyScanner(), new SourceScanner());

    private sealed class EmptyScanner : IConfigurationScanner
    {
        public ScanSummary Scan(IReadOnlyList<string> workspaceFolders, IScanSink sink, CancellationToken cancellationToken) => new()
        {
            State = "complete",
            ConfigFilesFound = 0,
            FilesAnalysed = 0,
            FilesSkipped = 0,
            FilesFailed = 0,
            FindingCount = 0,
            DiagnosticCount = 0,
            DurationMs = 0,
        };
    }

    public static TheoryData<string, string> ValidRequests() => ToTheory(RepoPaths.ExampleLines("valid", "analyzer-request"));

    public static TheoryData<string, string> InvalidRequests() => ToTheory(RepoPaths.ExampleLines("invalid", "analyzer-request"));

    public static TheoryData<string, string> ValidResponses() => ToTheory(RepoPaths.ExampleLines("valid", "analyzer-response"));

    [Theory]
    [MemberData(nameof(ValidRequests))]
    public void The_models_accept_every_valid_request_example(string name, string line)
    {
        var response = Dispatch(line);

        Assert.True(response.Error is null || !_rejectionCodes.Contains(response.Error.Code), $"{name} was rejected with {response.Error?.Code}");
    }

    [Theory]
    [MemberData(nameof(InvalidRequests))]
    public void The_models_reject_every_invalid_request_example(string name, string line)
    {
        var response = Dispatch(line);

        Assert.True(response.Error is not null && _rejectionCodes.Contains(response.Error.Code), $"{name} was not rejected");
    }

    [Theory]
    [MemberData(nameof(ValidResponses))]
    public void Every_valid_response_example_round_trips_through_the_models(string name, string line)
    {
        var model = JsonSerializer.Deserialize(line, ProtocolJsonContext.Default.AnalyzerResponse);

        Assert.NotNull(model);
        var roundTripped = ProtocolSerializer.SerializeToString(model);
        Assert.True(JsonNode.DeepEquals(JsonNode.Parse(line), JsonNode.Parse(roundTripped)), $"{name} changed in the round trip: {roundTripped}");
    }

    [Fact]
    public void Every_serialised_response_validates_against_the_response_schema()
    {
        var requests = RepoPaths.ExampleLines("valid", "analyzer-request")
            .Concat(RepoPaths.ExampleLines("invalid", "analyzer-request"))
            .Select(example => example.Line)
            .Concat(["{not json", "[]", "", "{\"protocolVersion\":\"1.0\",\"id\":\"6f1c2b4e-8a1d-4a53-9a0e-2d6f0e7b9c11\",\"method\":\"health\",\"params\":{},\"x\":1}"])
            .ToList();
        var responses = requests.Select(line => ProtocolSerializer.SerializeToString(Dispatch(line)))
            .Append(ProtocolSerializer.SerializeToString(RequestDispatcher.OversizeLine()))
            .Append(ProtocolSerializer.SerializeToString(new RequestDispatcher(() => throw new InvalidOperationException()).Dispatch(Encoding.UTF8.GetBytes(requests[0]))))
            .ToList();

        var results = ContractOracle.Validate("analyzer-response", responses);

        Assert.All(results.Zip(responses), pair => Assert.True(pair.First.Valid, $"{pair.Second} → {pair.First.Errors}"));
    }

    private static AnalyzerResponse Dispatch(string line) => _dispatcher.Dispatch(Encoding.UTF8.GetBytes(line));

    private static TheoryData<string, string> ToTheory(IEnumerable<(string Name, string Line)> examples)
    {
        var data = new TheoryData<string, string>();
        foreach (var (name, line) in examples)
        {
            data.Add(name, line);
        }

        Assert.NotEmpty(data);
        return data;
    }
}
