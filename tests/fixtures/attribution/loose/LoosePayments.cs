using System.Net.Http;
using System.Threading.Tasks;

namespace Loose;

public sealed class LoosePayments
{
    private readonly HttpClient _client = new();

    public async Task CallAsync()
    {
        await _client.GetAsync("https://payments.invalid/");
    }
}
