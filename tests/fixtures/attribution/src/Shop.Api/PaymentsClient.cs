using System;
using Grpc.Net.Client;
using System.Net.Http;
using System.Threading.Tasks;

namespace Shop.Api;

public sealed class PaymentsClient
{
    private readonly HttpClient _client = new();

    public async Task CallAsync()
    {
        await _client.GetAsync("https://payments.invalid/");
        _ = GrpcChannel.ForAddress(Environment.GetEnvironmentVariable("NOTIFY_URL")!);
    }
}
