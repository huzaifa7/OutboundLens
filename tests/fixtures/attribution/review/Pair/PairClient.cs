using System.Net.Http;
using System.Threading.Tasks;

namespace Review.Pair;

public sealed class PairClient
{
    private readonly HttpClient _client = new();

    public async Task CallAsync()
    {
        await _client.GetAsync("https://pair.invalid/");
    }
}
