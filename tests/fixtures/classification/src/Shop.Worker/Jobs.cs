using System;
using System.Net.Http;
using Microsoft.Extensions.Configuration;

namespace Shop.Worker;

public class Jobs
{
    public void Pay(HttpClient client, IConfiguration configuration)
    {
        // The same key as in Shop.Api, matched to this application's own value.
        client.BaseAddress = new Uri(configuration["Payments:Url"]);
    }

    public void Report(HttpClient client, IConfiguration configuration)
    {
        // Declared only by Shop.Api, so not matched.
        client.BaseAddress = new Uri(configuration["Reports:Endpoint"]);
    }
}
