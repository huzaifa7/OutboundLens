using System.Diagnostics;
using System.Globalization;
using System.Text.Json;
using System.Text.RegularExpressions;
using OutboundLens.Analyzer.Core.Protocol;
using OutboundLens.Analyzer.Core.Scanning;

namespace OutboundLens.Analyzer.Core;

/// <summary>
/// Turns one request line into exactly one response (contracts/analyzer-protocol.md), preceded for a scan by
/// notifications. Error messages are fixed text: nothing from the request except a well-formed UUID <c>id</c>
/// is ever copied into a response.
/// </summary>
public sealed partial class RequestDispatcher(
    Func<HealthResult> health,
    Action<Exception>? onUnhandled = null,
    IConfigurationScanner? scanner = null,
    ISourceScanner? sourceScanner = null,
    IAttributor? attributor = null)
{
    /// <summary>The longest accepted request line, in UTF-8 bytes, excluding the line terminator.</summary>
    public const int MaxLineBytes = 1024 * 1024;

    public const string HealthMethod = "health";
    public const string ScanConfigurationMethod = "scanConfiguration";
    public const string ScanWorkspaceMethod = "scanWorkspace";

    private static class Messages
    {
        public const string ParseError = "The request line is not valid JSON.";
        public const string InvalidRequest = "The request does not match the protocol schema.";
        public const string Oversize = "The request line exceeds the 1 MiB limit.";
        public const string MethodNotFound = "The requested method is not supported.";
        public const string UnsupportedVersion = "The protocol major version of the request is not supported.";
        public const string InternalError = "The analyzer failed to handle the request.";
    }

    [GeneratedRegex("^[0-9]+\\.[0-9]+\\z", RegexOptions.CultureInvariant)]
    private static partial Regex VersionPattern();

    [GeneratedRegex("^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}\\z", RegexOptions.CultureInvariant)]
    private static partial Regex UuidPattern();

    [GeneratedRegex("^(/|[A-Za-z]:[\\\\/]|\\\\\\\\)", RegexOptions.CultureInvariant)]
    private static partial Regex AbsolutePathPattern();

    /// <summary>The response to a line longer than <see cref="MaxLineBytes"/>, which is never parsed.</summary>
    public static AnalyzerResponse OversizeLine() => AnalyzerResponse.Failure(null, ErrorCodes.InvalidRequest, Messages.Oversize);

    /// <summary>Handles one request line. A scan's notifications go to <paramref name="notify"/> before this returns.</summary>
    public AnalyzerResponse Dispatch(ReadOnlySpan<byte> utf8Line, Action<AnalyzerNotification>? notify = null)
    {
        if (utf8Line.Length > MaxLineBytes)
        {
            return OversizeLine();
        }

        JsonDocument document;
        try
        {
            document = JsonDocument.Parse(utf8Line.ToArray());
        }
        catch (JsonException)
        {
            return AnalyzerResponse.Failure(null, ErrorCodes.ParseError, Messages.ParseError);
        }

        string? id = null;
        try
        {
            using (document)
            {
                var root = document.RootElement;
                if (root.ValueKind != JsonValueKind.Object)
                {
                    return Invalid(null);
                }

                id = ReadableId(root);
                return Dispatch(root, id, notify ?? (_ => { }));
            }
        }
#pragma warning disable CA1031 // Any failure must become an internal_error response, never a crash.
        catch (Exception ex)
#pragma warning restore CA1031
        {
            onUnhandled?.Invoke(ex);
            return AnalyzerResponse.Failure(id, ErrorCodes.InternalError, Messages.InternalError);
        }
    }

    private AnalyzerResponse Dispatch(JsonElement root, string? id, Action<AnalyzerNotification> notify)
    {
        AnalyzerRequest? request;
        try
        {
            request = root.Deserialize(ProtocolJsonContext.Default.AnalyzerRequest);
        }
        catch (JsonException)
        {
            return Invalid(id);
        }

        if (request is null || id is null || !VersionPattern().IsMatch(request.ProtocolVersion))
        {
            return Invalid(id);
        }

        if (!IsSupportedMajor(request.ProtocolVersion))
        {
            return AnalyzerResponse.Failure(
                id,
                ErrorCodes.UnsupportedProtocolVersion,
                Messages.UnsupportedVersion,
                new AnalyzerErrorData { SupportedVersions = ProtocolVersions.Supported });
        }

        if (scanner is not null && string.Equals(request.Method, ScanConfigurationMethod, StringComparison.Ordinal))
        {
            return Scan(scanner, source: null, attributor: null, request.Params, id, notify);
        }

        if (scanner is not null && sourceScanner is not null && string.Equals(request.Method, ScanWorkspaceMethod, StringComparison.Ordinal))
        {
            return Scan(scanner, sourceScanner, attributor, request.Params, id, notify);
        }

        if (!string.Equals(request.Method, HealthMethod, StringComparison.Ordinal))
        {
            return AnalyzerResponse.Failure(id, ErrorCodes.MethodNotFound, Messages.MethodNotFound);
        }

        if (request.Params.ValueKind != JsonValueKind.Object || request.Params.EnumerateObject().Any())
        {
            return Invalid(id);
        }

        return AnalyzerResponse.Success(id, health());
    }

    /// <summary>
    /// Scans for configuration and then, if <paramref name="source"/> is given, source code, in one stream;
    /// then, if <paramref name="attributor"/> is given, attributes what was found.
    /// </summary>
    private static AnalyzerResponse Scan(
        IConfigurationScanner configuration,
        ISourceScanner? source,
        IAttributor? attributor,
        JsonElement @params,
        string id,
        Action<AnalyzerNotification> notify)
    {
        var folders = ReadFolders(@params);
        if (folders is null)
        {
            return Invalid(id);
        }

        var sink = new BatchingScanSink(id, notify);
        var summary = configuration.Scan(folders, sink, CancellationToken.None);
        if (source is not null)
        {
            sink.BeginNextScan(summary.FilesAnalysed);
            var budget = Math.Max(0, ScanLimits.MaxFindings - sink.FindingCount);
            summary = Merge(summary, source.Scan(folders, sink, budget, CancellationToken.None));
        }

        if (attributor is not null)
        {
            // Everything found so far is sent before anything that refers to it.
            sink.Flush();
            var started = Stopwatch.GetTimestamp();
            var complete = attributor.Attribute(folders, sink.Findings, sink, CancellationToken.None);
            summary = summary with
            {
                State = complete ? summary.State : "partial",
                ApplicationCount = sink.ApplicationCount,
                ProjectFilesFound = sink.ProjectFilesFound,
                DurationMs = summary.DurationMs + (long)Stopwatch.GetElapsedTime(started).TotalMilliseconds,
            };
        }

        sink.Flush();
        return AnalyzerResponse.Success(id, summary with { FindingCount = sink.FindingCount, DiagnosticCount = sink.DiagnosticCount });
    }

    private static ScanSummary Merge(ScanSummary configuration, ScanSummary source) => configuration with
    {
        State = configuration.State == "partial" ? configuration.State : source.State,
        SourceFilesFound = source.SourceFilesFound ?? 0,
        FilesAnalysed = configuration.FilesAnalysed + source.FilesAnalysed,
        FilesSkipped = configuration.FilesSkipped + source.FilesSkipped,
        FilesFailed = configuration.FilesFailed + source.FilesFailed,
        DurationMs = configuration.DurationMs + source.DurationMs,
    };

    /// <summary>The folder paths of a scan request, or null if the params do not match the schema.</summary>
    private static List<string>? ReadFolders(JsonElement @params)
    {
        ScanRequestParams? parsed;
        try
        {
            parsed = @params.Deserialize(ProtocolJsonContext.Default.ScanRequestParams);
        }
        catch (JsonException)
        {
            return null;
        }

        if (parsed is null || parsed.WorkspaceFolders.Count is 0 or > ScanRequestParams.MaxFolders)
        {
            return null;
        }

        var paths = new List<string>(parsed.WorkspaceFolders.Count);
        foreach (var folder in parsed.WorkspaceFolders)
        {
            if (folder is null || folder.Path.Length > ScanRequestParams.MaxPathLength || !AbsolutePathPattern().IsMatch(folder.Path))
            {
                return null;
            }

            paths.Add(folder.Path);
        }

        return paths;
    }

    private static AnalyzerResponse Invalid(string? id) => AnalyzerResponse.Failure(id, ErrorCodes.InvalidRequest, Messages.InvalidRequest);

    /// <summary>The request's id, if it is present and a well-formed UUID; otherwise null.</summary>
    private static string? ReadableId(JsonElement root)
    {
        if (!root.TryGetProperty("id", out var element) || element.ValueKind != JsonValueKind.String)
        {
            return null;
        }

        var id = element.GetString();
        return id is not null && UuidPattern().IsMatch(id) ? id : null;
    }

    private static bool IsSupportedMajor(string version)
    {
        var major = version.AsSpan(0, version.IndexOf('.', StringComparison.Ordinal));
        return int.TryParse(major, NumberStyles.None, CultureInfo.InvariantCulture, out var value)
            && value == ProtocolVersions.SupportedMajor;
    }
}
