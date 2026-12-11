using System.Net.Http;
using System.Threading.Tasks;

namespace Shop.Billing;

public sealed class BillingClient
{
    private readonly HttpClient _client = new();

    public async Task CallAsync()
    {
        await _client.GetAsync("https://billing.invalid/");
    }
}
