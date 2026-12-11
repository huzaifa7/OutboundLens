using System.Net.Http;
using System.Threading.Tasks;

namespace Shop.Common;

public sealed class CommonClient
{
    private readonly HttpClient _client = new();

    public async Task CallAsync()
    {
        await _client.GetAsync("https://common.invalid/");
    }
}
