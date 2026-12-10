using System;
using System.Net.Http;
using Microsoft.Data.SqlClient;
using Microsoft.Extensions.Configuration;

namespace Repeats;

public sealed class Second
{
    public void Run(HttpClient client, IConfiguration configuration, string address)
    {
        client.GetAsync("https://someone:fixture-password@repeated.invalid/api");
        var orders = new SqlConnection("Data Source=Repeated-DB.invalid,1433;Initial Catalog=orders;Password=fixture-two");
        client.BaseAddress = new Uri(configuration["Repeats:Url"]!);
        client.BaseAddress = new Uri(address);
    }
}
