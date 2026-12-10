// One destination written several ways, here and in Second.cs (spec FR-017).
using System;
using System.Net.Http;
using Microsoft.Data.SqlClient;
using Microsoft.Extensions.Configuration;

namespace Repeats;

public sealed class First
{
    public void Run(HttpClient client, IConfiguration configuration, string address)
    {
        client.GetAsync("https://repeated.invalid/api");
        client.GetAsync("HTTPS://Repeated.Invalid:443/api/");
        var orders = new SqlConnection("Server=repeated-db.invalid;Database=orders;Password=fixture-one");
        var billing = new SqlConnection("Server=repeated-db.invalid;Database=billing;Password=fixture-one");
        client.BaseAddress = new Uri(configuration["Repeats:Url"]!);
        client.BaseAddress = new Uri(address);
    }
}
