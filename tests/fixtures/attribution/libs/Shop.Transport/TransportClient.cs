using System.Net.Http;
using System.Threading.Tasks;

namespace Shop.Transport;

public sealed class TransportClient
{
    private readonly HttpClient _client = new();

    public async Task CallAsync()
    {
        await _client.GetAsync("https://transport.invalid/");
    }
}
