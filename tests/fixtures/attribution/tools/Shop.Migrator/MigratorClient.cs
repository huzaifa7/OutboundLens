using System.Net.Http;
using System.Threading.Tasks;

namespace Shop.Migrator;

public sealed class MigratorClient
{
    private readonly HttpClient _client = new();

    public async Task CallAsync()
    {
        await _client.GetAsync("https://migrator.invalid/");
    }
}
