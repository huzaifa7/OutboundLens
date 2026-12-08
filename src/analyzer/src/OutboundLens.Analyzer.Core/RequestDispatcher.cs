using System.Globalization;
using System.Text.Json;
using System.Text.RegularExpressions;
using OutboundLens.Analyzer.Core.Protocol;

namespace OutboundLens.Analyzer.Core;

/// <summary>
/// Turns one request line into exactly one response (contracts/analyzer-protocol.md). Error messages are
/// fixed text: nothing from the request except a well-formed UUID <c>id</c> is ever copied into a response.
/// </summary>
public sealed partial class RequestDispatcher(Func<HealthResult> health, Action<Exception>? onUnhandled = null)
{
    /// <summary>The longest accepted request line, in UTF-8 bytes, excluding the line terminator.</summary>
    public const int MaxLineBytes = 1024 * 1024;

    public const string HealthMethod = "health";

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

    /// <summary>The response to a line longer than <see cref="MaxLineBytes"/>, which is never parsed.</summary>
    public static AnalyzerResponse OversizeLine() => AnalyzerResponse.Failure(null, ErrorCodes.InvalidRequest, Messages.Oversize);

    public AnalyzerResponse Dispatch(ReadOnlySpan<byte> utf8Line)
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
                return Dispatch(root, id);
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

    private AnalyzerResponse Dispatch(JsonElement root, string? id)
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
