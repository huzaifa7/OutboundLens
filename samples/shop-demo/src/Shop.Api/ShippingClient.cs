using System.Net.Http;
using Microsoft.Extensions.Configuration;

namespace Shop.Api;

/// <summary>The shipping service's address is set where the shop is deployed, not in the repository.</summary>
public sealed class ShippingClient(IConfiguration configuration)
{
    public HttpClient Create() => new() { BaseAddress = new Uri(configuration["Shipping:BaseUrl"]!) };
}
