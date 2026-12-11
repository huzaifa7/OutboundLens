// Included by wildcard by Shop.Admin.
using System.Net.Http;
using System.Threading.Tasks;

namespace Shared;

public sealed class MetricsClient
{
    private readonly HttpClient _client = new();

    public Task CallAsync() => _client.GetAsync("https://metrics.invalid/");
}
