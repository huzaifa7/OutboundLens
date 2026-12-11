using System.Net.Http;
using System.Threading.Tasks;

namespace Shop.Orphan;

public sealed class OrphanClient
{
    private readonly HttpClient _client = new();

    public async Task CallAsync()
    {
        await _client.GetAsync("https://orphan.invalid/");
    }
}
