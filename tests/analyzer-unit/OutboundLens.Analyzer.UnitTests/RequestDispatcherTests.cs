using System.Text;
using OutboundLens.Analyzer.Core;
using OutboundLens.Analyzer.Core.Handlers;
using OutboundLens.Analyzer.Core.Protocol;

namespace OutboundLens.Analyzer.UnitTests;

public sealed class RequestDispatcherTests
{
    private const string Id = "6f1c2b4e-8a1d-4a53-9a0e-2d6f0e7b9c11";
    private const string Canary = "OUTBOUNDLENS_CANARY_SECRET_9f3c";

    private static readonly RequestDispatcher _dispatcher = new(new HealthHandler("0.1.0", "10.0.0").Handle);

    private static AnalyzerResponse Dispatch(string line) => _dispatcher.Dispatch(Encoding.UTF8.GetBytes(line));

    private static string Request(string version = "1.0", string method = "health", string @params = "{}", string extra = "") =>
        $$"""{"protocolVersion":"{{version}}","id":"{{Id}}","method":"{{method}}","params":{{@params}}{{extra}}}""";

    [Fact]
    public void Health_returns_the_placeholder_result()
    {
        var response = Dispatch(Request());

        Assert.Null(response.Error);
        Assert.Equal(Id, response.Id);
        Assert.Equal("1.7", response.ProtocolVersion);
        var result = Assert.IsType<HealthResult>(response.Result);
        Assert.True(result.Placeholder);
        Assert.Equal("ok", result.Status);
        Assert.Equal("0.1.0", result.AnalyzerVersion);
        Assert.Equal("10.0.0", result.RuntimeVersion);
        Assert.Equal(["1.7"], result.SupportedProtocolVersions);
        Assert.Empty(result.Capabilities);
    }

    [Fact]
    public void A_later_minor_version_of_the_same_major_is_accepted()
    {
        var response = Dispatch(Request(version: "1.7"));

        Assert.NotNull(response.Result);
        Assert.Equal("1.7", response.ProtocolVersion);
    }

    [Fact]
    public void An_unknown_method_is_method_not_found()
    {
        AssertError(Dispatch(Request(method: "analyze")), ErrorCodes.MethodNotFound, Id);
    }

    [Fact]
    public void Another_major_version_is_unsupported_and_lists_supported_versions()
    {
        var error = AssertError(Dispatch(Request(version: "2.0")), ErrorCodes.UnsupportedProtocolVersion, Id);

        Assert.Equal(["1.7"], error.Data?.SupportedVersions);
    }

    [Theory]
    [InlineData("{not json")]
    [InlineData("")]
    [InlineData("{\"protocolVersion\":\"1.0\"")]
    public void Malformed_json_is_a_parse_error_with_a_null_id(string line)
    {
        AssertError(Dispatch(line), ErrorCodes.ParseError, null);
    }

    [Fact]
    public void Invalid_utf8_is_a_parse_error()
    {
        byte[] line = [(byte)'{', 0xC3, 0x28, (byte)'}'];

        AssertError(_dispatcher.Dispatch(line), ErrorCodes.ParseError, null);
    }

    [Fact]
    public void An_extra_property_is_an_invalid_request_that_keeps_the_id()
    {
        AssertError(Dispatch(Request(extra: ",\"extra\":1")), ErrorCodes.InvalidRequest, Id);
    }

    [Fact]
    public void Non_empty_params_are_an_invalid_request()
    {
        AssertError(Dispatch(Request(@params: "{\"path\":\"x\"}")), ErrorCodes.InvalidRequest, Id);
    }

    [Theory]
    [InlineData("""{"protocolVersion":"1.0","method":"health","params":{}}""")]
    [InlineData("""{"protocolVersion":"1.0","id":"not-a-uuid","method":"health","params":{}}""")]
    [InlineData("""{"protocolVersion":"1.0","id":null,"method":"health","params":{}}""")]
    [InlineData("""{"protocolVersion":"1.0","id":7,"method":"health","params":{}}""")]
    [InlineData("[]")]
    [InlineData("\"health\"")]
    public void A_request_without_a_readable_id_is_invalid_with_a_null_id(string line)
    {
        AssertError(Dispatch(line), ErrorCodes.InvalidRequest, null);
    }

    [Theory]
    [InlineData("v1")]
    [InlineData("1")]
    [InlineData("1.0.0")]
    [InlineData("١.٠")]
    public void A_malformed_protocol_version_is_an_invalid_request(string version)
    {
        AssertError(Dispatch(Request(version: version)), ErrorCodes.InvalidRequest, Id);
    }

    [Fact]
    public void A_duplicate_property_is_an_invalid_request()
    {
        AssertError(Dispatch(Request(extra: ",\"method\":\"health\"")), ErrorCodes.InvalidRequest, Id);
    }

    [Fact]
    public void A_line_over_one_mebibyte_is_an_invalid_request_with_a_null_id()
    {
        var line = Request(extra: $",\"pad\":\"{new string('x', RequestDispatcher.MaxLineBytes)}\"");

        AssertError(Dispatch(line), ErrorCodes.InvalidRequest, null);
        AssertError(RequestDispatcher.OversizeLine(), ErrorCodes.InvalidRequest, null);
    }

    [Fact]
    public void An_unhandled_exception_is_an_internal_error_that_does_not_leak_the_exception()
    {
        Exception? reported = null;
        var dispatcher = new RequestDispatcher(() => throw new InvalidOperationException(Canary), ex => reported = ex);

        var response = dispatcher.Dispatch(Encoding.UTF8.GetBytes(Request()));

        var error = AssertError(response, ErrorCodes.InternalError, Id);
        Assert.DoesNotContain(Canary, error.Message, StringComparison.Ordinal);
        Assert.IsType<InvalidOperationException>(reported);
    }

    [Theory]
    [InlineData("{\"protocolVersion\":\"1.0\",\"id\":\"" + Id + "\",\"method\":\"" + Canary + "\",\"params\":{}}")]
    [InlineData("{\"protocolVersion\":\"1.0\",\"id\":\"" + Id + "\",\"method\":\"health\",\"params\":{\"" + Canary + "\":1}}")]
    [InlineData("{\"protocolVersion\":\"1.0\",\"id\":\"" + Id + "\",\"method\":\"health\",\"params\":{},\"" + Canary + "\":1}")]
    [InlineData("{\"protocolVersion\":\"" + Canary + "\",\"id\":\"" + Id + "\",\"method\":\"health\",\"params\":{}}")]
    [InlineData("{\"protocolVersion\":\"1.0\",\"id\":\"" + Canary + "\",\"method\":\"health\",\"params\":{}}")]
    [InlineData("{" + Canary)]
    public void The_response_never_echoes_request_content(string line)
    {
        var serialized = ProtocolSerializer.SerializeToString(Dispatch(line));

        Assert.DoesNotContain(Canary, serialized, StringComparison.Ordinal);
        Assert.DoesNotContain("9f3c", serialized, StringComparison.Ordinal);
    }

    [Fact]
    public void Responses_serialise_to_one_line_with_a_null_id_written_explicitly()
    {
        var serialized = ProtocolSerializer.SerializeToString(Dispatch("{"));

        Assert.DoesNotContain('\n', serialized);
        Assert.Contains("\"id\":null", serialized, StringComparison.Ordinal);
        Assert.DoesNotContain("\"result\"", serialized, StringComparison.Ordinal);
    }

    private static AnalyzerError AssertError(AnalyzerResponse response, string code, string? id)
    {
        Assert.Null(response.Result);
        var error = Assert.IsType<AnalyzerError>(response.Error);
        Assert.Equal(code, error.Code);
        Assert.Equal(id, response.Id);
        Assert.Equal("1.7", response.ProtocolVersion);
        Assert.InRange(error.Message.Length, 1, 500);
        return error;
    }
}
