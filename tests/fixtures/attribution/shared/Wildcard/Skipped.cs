// Excluded from the wildcard, so no project includes it.
using System.Net.Http;
using System.Threading.Tasks;

namespace Shared;

public sealed class Skipped
{
    private readonly HttpClient _client = new();

    public Task CallAsync() => _client.GetAsync("https://skipped.invalid/");
}
