// Included by name by Shop.Cli.
using System.Net.Http;
using System.Threading.Tasks;

namespace Shared;

public sealed class AuditClient
{
    private readonly HttpClient _client = new();

    public Task CallAsync() => _client.GetAsync("https://audit.invalid/events");
}
