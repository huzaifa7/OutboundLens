using System.Net.Http;
using System.Threading.Tasks;

namespace Shop.Scripts;

public sealed class ScriptsClient
{
    private readonly HttpClient _client = new();

    public async Task CallAsync()
    {
        await _client.GetAsync("https://scripts.invalid/");
    }
}
