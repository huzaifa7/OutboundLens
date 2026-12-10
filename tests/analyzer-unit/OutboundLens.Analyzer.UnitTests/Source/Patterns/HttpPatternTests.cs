namespace OutboundLens.Analyzer.UnitTests.Source.Patterns;

/// <summary>One detecting and one non-detecting case per HTTP pattern (source-discovery-rules.md section 3).</summary>
public sealed class HttpPatternTests
{
    private static string Http(string body) => $$"""
        using System;
        using System.Net.Http;
        using System.Net.Http.Json;
        using System.Net;
        using System.Net.WebSockets;
        using Microsoft.Extensions.DependencyInjection;
        class A
        {
            async void M(HttpClient client, ClientWebSocket socket, IServiceCollection services, string url)
            {
                {{body}}
            }
        }
        """;

    [Theory]
    [InlineData("client.BaseAddress = new Uri(\"https://api.invalid/\");")]
    [InlineData("var c = new HttpClient { BaseAddress = new Uri(\"https://api.invalid/\") };")]
    [InlineData("HttpClient c = new() { BaseAddress = new(\"https://api.invalid/\") };")]
    [InlineData("services.AddHttpClient(\"orders\", c => c.BaseAddress = new Uri(\"https://api.invalid/\"));")]
    [InlineData("services.AddHttpClient<A>((sp, c) => { c.BaseAddress = new Uri(\"https://api.invalid/\"); });")]
    public void Base_address(string body) =>
        PatternAssert.Detects(Http(body), "http.baseAddress", "http-api", "HttpClient.BaseAddress");

    [Theory]
    [InlineData("options.BaseAddress = \"somewhere\";")]
    [InlineData("var c = new HttpClient();")]
    [InlineData("var c = new Settings { BaseAddress = url };")]
    [InlineData("client.BaseAddress = new Uri(\"api/v1\", UriKind.Relative);")]
    public void Base_address_not_reported(string body) => PatternAssert.ReportsNothing(Http(body));

    [Theory]
    [InlineData("GetAsync")]
    [InlineData("GetStringAsync")]
    [InlineData("GetByteArrayAsync")]
    [InlineData("GetStreamAsync")]
    [InlineData("PostAsync")]
    [InlineData("PutAsync")]
    [InlineData("PatchAsync")]
    [InlineData("DeleteAsync")]
    [InlineData("GetFromJsonAsync<A>")]
    [InlineData("PostAsJsonAsync")]
    [InlineData("PutAsJsonAsync")]
    [InlineData("PatchAsJsonAsync")]
    public void Request_with_an_absolute_address(string method) =>
        PatternAssert.Detects(
            Http($"await client.{method}(\"https://api.invalid/orders\", null);"),
            "http.request",
            "http-api",
            "HttpClient." + method.Split('<')[0]);

    [Theory]
    [InlineData("await client.GetAsync(url);")]
    [InlineData("await client.GetAsync(\"api/orders\");")]
    [InlineData("await client.GetAsync($\"/orders/{url}\");")]
    [InlineData("await client.GetAsync($\"{url}/orders\");")]
    [InlineData("await client.GetAsync($\"https://{url}/orders\");")]
    [InlineData("Cache cache = null; await cache.GetAsync(\"https://api.invalid/orders\");")]
    public void Request_without_a_literal_host_or_on_another_type(string body) => PatternAssert.ReportsNothing(Http(body));

    [Fact]
    public void A_request_on_a_receiver_of_unstated_type_is_inferred()
    {
        var finding = Assert.Single(SourceHarness.Find(Http("var c = Factory.Create(); await c.GetAsync(\"https://api.invalid/\");")));

        Assert.Equal("inferred", finding.Status);
    }

    [Fact]
    public void Request_message() =>
        PatternAssert.Detects(
            Http("var m = new HttpRequestMessage(HttpMethod.Get, \"https://api.invalid/\");"),
            "http.requestMessage",
            "http-api",
            "new HttpRequestMessage");

    [Theory]
    [InlineData("var m = new HttpRequestMessage(HttpMethod.Get, url);")]
    [InlineData("var m = new HttpRequestMessage();")]
    public void Request_message_not_reported(string body) => PatternAssert.ReportsNothing(Http(body));

    [Fact]
    public void Web_request() =>
        PatternAssert.Detects(Http("var r = WebRequest.Create(\"https://api.invalid/\");"), "http.webRequest", "http-api", "WebRequest.Create");

    [Fact]
    public void Web_request_not_reported() => PatternAssert.ReportsNothing(Http("var r = WebRequest.Create(url);"));

    [Fact]
    public void Web_socket() =>
        PatternAssert.Detects(
            Http("await socket.ConnectAsync(new Uri(\"wss://feed.invalid/\"), default);"),
            "http.webSocket",
            "http-api",
            "ClientWebSocket.ConnectAsync");

    [Theory]
    [InlineData("await socket.ConnectAsync(new Uri(url), default);")]
    [InlineData("var other = Factory.Create(); await other.ConnectAsync(new Uri(\"wss://feed.invalid/\"), default);")]
    public void Web_socket_not_reported(string body) => PatternAssert.ReportsNothing(Http(body));

    [Theory]
    [InlineData("using RestSharp; var c = new RestClient(\"https://api.invalid/\");", "new RestClient")]
    [InlineData("using RestSharp; var c = new RestClientOptions(\"https://api.invalid/\");", "new RestClientOptions")]
    public void Rest_client(string code, string api) => PatternAssert.Detects(code, "http.restClient", "http-api", api);

    [Theory]
    [InlineData("using RestSharp; var c = new RestClient();")]
    [InlineData("using RestSharp; var c = new RestClient(new RestClientOptions { });")]
    public void Rest_client_not_reported(string code) => PatternAssert.ReportsNothing(code);

    [Fact]
    public void Refit() =>
        PatternAssert.Detects(
            "using Refit; var api = RestService.For<IOrders>(\"https://api.invalid/\");",
            "http.refit",
            "http-api",
            "RestService.For");

    [Fact]
    public void Refit_not_reported() => PatternAssert.ReportsNothing("using Refit; var api = RestService.For<IOrders>(new System.Net.Http.HttpClient());");

    [Fact]
    public void Grpc() =>
        PatternAssert.Detects(
            "using Grpc.Net.Client; var c = GrpcChannel.ForAddress(\"https://grpc.invalid\");",
            "http.grpc",
            "http-api",
            "GrpcChannel.ForAddress");

    [Fact]
    public void Grpc_not_reported() =>
        PatternAssert.ReportsNothing("class GrpcChannel { public static object ForAddress(string s) => s; static object M() => GrpcChannel.ForAddress(\"x\"); }");
}
