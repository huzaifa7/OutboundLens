using System.Net.Http;
using System.Threading.Tasks;

var client = new HttpClient();
await client.GetAsync("https://startup.invalid/");
await Warm();

async Task Warm()
{
    await client.GetAsync("https://warmup.invalid/");
}
