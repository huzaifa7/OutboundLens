using System.Net.Http;

namespace Shop.Common;

/// <summary>Prices in other currencies. The API and the functions both use this library.</summary>
public sealed class ExchangeRates
{
    private readonly HttpClient _client = new() { BaseAddress = new Uri("https://rates.example/v2/") };

    public Task<string> LatestAsync(string currency) => _client.GetStringAsync($"latest/{currency}");
}
