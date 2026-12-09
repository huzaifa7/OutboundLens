using System.Diagnostics;
using System.Text;
using System.Text.Json;
using OutboundLens.Analyzer.Tests.Shared;

namespace OutboundLens.Analyzer.IntegrationTests;

/// <summary>
/// _runs the published analyzer as the host does (contracts/analyzer-protocol.md, Transport): one request
/// on stdin, stdin closed, one response on stdout. Requires `npm run build` to have published it.
/// </summary>
public sealed class AnalyzerProcessTests
{
    private const string Canary = "OUTBOUNDLENS_CANARY_SECRET_9f3c";
    private const string Id = "6f1c2b4e-8a1d-4a53-9a0e-2d6f0e7b9c11";

    private sealed record Run(string Name, string Stdout, string Stderr, int ExitCode);

    private static readonly string[] _levels = ["debug", "info", "warn", "error"];

    private static readonly Lazy<IReadOnlyList<Run>> _runs = new(RunAll);

    [Fact]
    public void Every_request_gets_exactly_one_schema_valid_response_line_after_any_notifications()
    {
        var runs = _runs.Value;
        Assert.All(runs, run => Assert.EndsWith("\n", run.Stdout, StringComparison.Ordinal));
        var lines = runs.Select(run => (run.Name, Lines: run.Stdout.Split('\n', StringSplitOptions.RemoveEmptyEntries))).ToList();
        Assert.All(lines, run => Assert.NotEmpty(run.Lines));
        Assert.All(
            lines.Where(run => !run.Name.StartsWith("analyzer-request--scan", StringComparison.Ordinal)),
            run => Assert.Single(run.Lines));

        var responses = ContractOracle.Validate("analyzer-response", lines.Select(run => run.Lines[^1]).ToList());
        Assert.All(responses.Zip(lines), pair => Assert.True(pair.First.Valid, $"{pair.Second.Name}: {pair.Second.Lines[^1]} → {pair.First.Errors}"));

        var notifications = lines.SelectMany(run => run.Lines[..^1]).ToList();
        if (notifications.Count > 0)
        {
            Assert.All(ContractOracle.Validate("analyzer-notification", notifications), r => Assert.True(r.Valid, r.Errors));
        }
    }

    [Fact]
    public void The_health_request_gets_the_placeholder_result_for_its_id()
    {
        var run = _runs.Value.Single(r => r.Name == "analyzer-request--health.json");

        using var doc = JsonDocument.Parse(run.Stdout);
        Assert.Equal(Id, doc.RootElement.GetProperty("id").GetString());
        Assert.True(doc.RootElement.GetProperty("result").GetProperty("placeholder").GetBoolean());
    }

    [Fact]
    public void Every_stderr_line_is_a_json_log_record()
    {
        Assert.All(_runs.Value, run =>
        {
            var lines = run.Stderr.Split('\n', StringSplitOptions.RemoveEmptyEntries);
            Assert.NotEmpty(lines);
            Assert.All(lines, line =>
            {
                using var doc = JsonDocument.Parse(line);
                var root = doc.RootElement;
                Assert.Equal(JsonValueKind.String, root.GetProperty("ts").ValueKind);
                Assert.Contains(root.GetProperty("level").GetString(), _levels);
                Assert.Equal(JsonValueKind.String, root.GetProperty("event").ValueKind);
                Assert.Equal(JsonValueKind.Object, root.GetProperty("fields").ValueKind);
            });
        });
    }

    [Fact]
    public void The_process_exits_zero_when_stdin_closes()
    {
        Assert.All(_runs.Value, run => Assert.True(run.ExitCode == 0, $"{run.Name} exited {run.ExitCode}: {run.Stderr}"));
    }

    [Fact]
    public void The_planted_canary_never_appears_in_stdout_or_stderr()
    {
        Assert.All(_runs.Value, run =>
        {
            Assert.DoesNotContain(Canary, run.Stdout, StringComparison.Ordinal);
            Assert.DoesNotContain(Canary, run.Stderr, StringComparison.Ordinal);
        });
    }

    private static List<Run> RunAll()
    {
        Assert.True(File.Exists(RepoPaths.PublishedAnalyzer), $"Published analyzer not found at {RepoPaths.PublishedAnalyzer}; run `npm run build` first.");

        var inputs = RepoPaths.ExampleLines("valid", "analyzer-request")
            .Concat(RepoPaths.ExampleLines("invalid", "analyzer-request"))
            .Select(example => (example.Name, Encoding.UTF8.GetBytes(example.Line + "\n")))
            .Concat(
            [
                ("malformed-json", Encoding.UTF8.GetBytes("{" + Canary + "\n")),
                ("canary-in-method", Encoding.UTF8.GetBytes($$$"""{"protocolVersion":"1.0","id":"{{{Id}}}","method":"{{{Canary}}}","params":{}}""" + "\n")),
                ("canary-in-extra-property", Encoding.UTF8.GetBytes($$$"""{"protocolVersion":"1.0","id":"{{{Id}}}","method":"health","params":{},"{{{Canary}}}":"{{{Canary}}}"}""" + "\n")),
                ("canary-in-params", Encoding.UTF8.GetBytes($$$"""{"protocolVersion":"1.0","id":"{{{Id}}}","method":"health","params":{"path":"{{{Canary}}}"}}""" + "\n")),
                ("oversize-line", Encoding.UTF8.GetBytes($$$"""{"protocolVersion":"1.0","id":"{{{Id}}}","method":"health","params":{},"pad":"{{{Canary}}}{{{new string('x', (1024 * 1024) + 16)}}}"}""" + "\n")),
                ("crlf-line-ending", Encoding.UTF8.GetBytes($$$"""{"protocolVersion":"1.0","id":"{{{Id}}}","method":"health","params":{}}""" + "\r\n")),
            ]);

        return inputs.Select(input => RunAnalyzer(input.Item1, input.Item2)).ToList();
    }

    private static Run RunAnalyzer(string name, byte[] stdin)
    {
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
        start.Environment["OUTBOUNDLENS_CANARY"] = Canary;

        using var process = Process.Start(start) ?? throw new InvalidOperationException("dotnet did not start");
        var stdoutTask = process.StandardOutput.ReadToEndAsync();
        var stderrTask = process.StandardError.ReadToEndAsync();
        process.StandardInput.BaseStream.Write(stdin);
        process.StandardInput.Close();

        if (!process.WaitForExit(15_000))
        {
            process.Kill(entireProcessTree: true);
            throw new TimeoutException($"{name}: the analyzer did not exit within 15 s");
        }

        return new Run(name, stdoutTask.GetAwaiter().GetResult(), stderrTask.GetAwaiter().GetResult(), process.ExitCode);
    }
}
