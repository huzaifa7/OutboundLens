using System.Net;
using System.Net.WebSockets;
using Grpc.Net.Client;
using Refit;
using RestSharp;

namespace Shop.Api.Clients;

public sealed class CatalogueClient
{
    private static readonly string Shipping = "https://shipping.invalid/";

    private readonly HttpClient _client = new();

    public CatalogueClient()
    {
        _client.BaseAddress = new Uri(Endpoints.Catalogue);
    }

    public async Task CallAsync(string url, Guid id)
    {
        await _client.GetAsync($"https://orders.invalid/orders/{id}");
        await _client.GetAsync(url);
        await _client.PostAsync(
            "https://audit.invalid/events",
            null);
        var request = new HttpRequestMessage(HttpMethod.Get, Shipping);
        var legacy = WebRequest.Create("http://legacy.invalid/soap");
        var rest = new RestClient("https://rest.invalid/");
        var api = RestService.For<ICatalogueApi>("https://refit.invalid/");
        var channel = GrpcChannel.ForAddress(Environment.GetEnvironmentVariable("PRICING_GRPC_URL")!);

        using var socket = new ClientWebSocket();
        await socket.ConnectAsync(new Uri("wss://feed.invalid/prices"), CancellationToken.None);
    }
}
