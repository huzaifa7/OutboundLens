using System.Net.Http;
using System.Threading.Tasks;

namespace Loose;

public sealed class LooseClient
{
    private readonly HttpClient _client = new();

    public async Task CallAsync()
    {
        await _client.GetAsync("https://loose.invalid/");
    }
}
