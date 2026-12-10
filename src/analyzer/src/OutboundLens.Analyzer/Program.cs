using System.Diagnostics;
using System.Reflection;
using OutboundLens.Analyzer.Attribution;
using OutboundLens.Analyzer.Configuration;
using OutboundLens.Analyzer.Core;
using OutboundLens.Analyzer.Core.Handlers;
using OutboundLens.Analyzer.Core.Protocol;
using OutboundLens.Analyzer.Source;

namespace OutboundLens.Analyzer;

/// <summary>
/// The analyzer process (contracts/analyzer-protocol.md): UTF-8 request lines on stdin, one response line per
/// request on stdout (preceded for a scan by notification lines) and nothing else there, JSON-lines logs on stderr. Exits 0 when stdin closes. Reads no
/// environment variables and takes no arguments.
/// </summary>
internal static class Program
{
    private static async Task<int> Main()
    {
        using var stderr = Console.OpenStandardError();
        var logger = new StderrJsonLogger(stderr);
        try
        {
            using var stdin = Console.OpenStandardInput();
            using var stdout = Console.OpenStandardOutput();
            var analyzerVersion = AnalyzerVersion();
            logger.Info("analyzer.started", ("analyzerVersion", analyzerVersion), ("runtimeVersion", Environment.Version.ToString()), ("protocolVersion", ProtocolVersions.Current));

            var health = new HealthHandler(analyzerVersion, Environment.Version.ToString());
            var dispatcher = new RequestDispatcher(
                health.Handle,
                ex => logger.Error("request.unhandled_exception", ("exceptionType", ex.GetType().FullName), ("stackTrace", ex.StackTrace)),
                new ConfigurationScanner(),
                new SourceScanner(),
                new Attributor());

            void WriteLine(byte[] bytes)
            {
                stdout.Write(bytes);
                stdout.WriteByte((byte)'\n');
                stdout.Flush();
            }

            var handled = 0;
            await foreach (var line in LineReader.ReadLinesAsync(stdin, RequestDispatcher.MaxLineBytes).ConfigureAwait(false))
            {
                if (!line.Oversize && line.Bytes.IsEmpty)
                {
                    continue;
                }

                var started = Stopwatch.GetTimestamp();
                var response = line.Oversize
                    ? RequestDispatcher.OversizeLine()
                    : dispatcher.Dispatch(line.Bytes.Span, notification => WriteLine(ProtocolSerializer.SerializeToUtf8(notification)));
                WriteLine(ProtocolSerializer.SerializeToUtf8(response));
                handled++;

                var scan = response.Result as ScanSummary;
                logger.Info(
                    "request.handled",
                    ("outcome", response.Error is null ? "result" : "error"),
                    ("errorCode", response.Error?.Code),
                    ("findings", scan?.FindingCount),
                    ("diagnostics", scan?.DiagnosticCount),
                    ("durationMs", Stopwatch.GetElapsedTime(started).TotalMilliseconds));
            }

            logger.Info("analyzer.stopped", ("requests", handled));
            return 0;
        }
#pragma warning disable CA1031 // Last-chance handler: log the failure to stderr and exit non-zero rather than crash with output.
        catch (Exception ex)
#pragma warning restore CA1031
        {
            logger.Error("analyzer.fatal", ("exceptionType", ex.GetType().FullName), ("stackTrace", ex.StackTrace));
            return 1;
        }
    }

    private static string AnalyzerVersion()
    {
        var version = typeof(Program).Assembly.GetCustomAttribute<AssemblyInformationalVersionAttribute>()?.InformationalVersion;
        return string.IsNullOrEmpty(version) ? "0.0.0" : version;
    }
}
