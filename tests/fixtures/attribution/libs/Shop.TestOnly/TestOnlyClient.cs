using System.Net.Http;
using System.Threading.Tasks;

namespace Shop.TestOnly;

public sealed class TestOnlyClient
{
    private readonly HttpClient _client = new();

    public async Task CallAsync()
    {
        await _client.GetAsync("https://test-only.invalid/");
    }
}
