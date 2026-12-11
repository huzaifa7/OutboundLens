using System;
using System.Net.Http;
using Microsoft.Data.SqlClient;
using Microsoft.Extensions.Configuration;
using StackExchange.Redis;

namespace Shop.Api;

public class Clients
{
    private readonly IConfiguration _configuration;

    public Clients(IConfiguration configuration) => _configuration = configuration;

    public void Catalogue(HttpClient client)
    {
        // The address in appsettings.json, written another way: one dependency.
        client.GetAsync("https://catalogue.invalid/v1?token=OUTBOUNDLENS_CANARY_SOURCE_QUERY");
    }

    public void Payments(HttpClient client)
    {
        // Read by name; two settings files give two addresses.
        client.BaseAddress = new Uri(_configuration["Payments:Url"]);
    }

    public void Orders()
    {
        var connection = new SqlConnection(_configuration.GetConnectionString("Orders"));
    }

    public void Billing(HttpClient client)
    {
        var billing = _configuration.GetSection("Billing");
        client.BaseAddress = new Uri(billing["Url"]);
    }

    public void Nested(HttpClient client)
    {
        client.BaseAddress = new Uri(_configuration.GetSection("Outer").GetSection("Inner")["Url"]);
    }

    public void Passed(HttpClient client, IConfigurationSection section)
    {
        // The section's name cannot be known here.
        client.BaseAddress = new Uri(section["Url"]);
    }

    public void Twice(HttpClient first, HttpClient second, string address)
    {
        first.BaseAddress = new Uri(address);
        second.BaseAddress = new Uri(address);
    }

    public void Once(HttpClient client, string address)
    {
        client.BaseAddress = new Uri(address);
    }

    public void Shared()
    {
        // One destination used as two different things.
        var cache = ConnectionMultiplexer.Connect("shared.invalid:7000");
        var database = new SqlConnection("Server=shared.invalid,7000");
    }
}
