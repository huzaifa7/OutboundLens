using System.Net.Http;
using System.Threading.Tasks;

namespace Review.Unsure;

public sealed class UnsureClient
{
    private readonly HttpClient _client = new();

    public async Task CallAsync()
    {
        await _client.GetAsync("https://unsure.invalid/");
    }
}
