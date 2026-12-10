// Every secret here is the fake canary of spec SC-005. None of them may appear in any output.
// comment: https://api.invalid/OUTBOUNDLENS_CANARY_SECRET_9f3c
using System;
using System.Net.Http;
using Microsoft.Data.SqlClient;
using StackExchange.Redis;

namespace Secrets;

/// <summary>XML documentation: Password=OUTBOUNDLENS_CANARY_SECRET_9f3c</summary>
public sealed class PlantedSecrets
{
    private const string PathPart = "OUTBOUNDLENS_CANARY_SECRET_9f3c";

    public void ConnectionStrings()
    {
        var sql = new SqlConnection("Server=secrets-sql.invalid;Database=orders;User Id=shop;Password=OUTBOUNDLENS_CANARY_SECRET_9f3c");
        ConnectionMultiplexer.Connect("secrets-cache.invalid:6379,password=OUTBOUNDLENS_CANARY_SECRET_9f3c");
        var unreadable = new SqlConnection("OUTBOUNDLENS_CANARY_SECRET_9f3c");
    }

    public void Urls(HttpClient client, string id, IConfiguration configuration)
    {
        client.GetAsync("https://OUTBOUNDLENS_CANARY_SECRET_9f3c@secrets-user.invalid/");
        client.GetAsync("https://user:OUTBOUNDLENS_CANARY_SECRET_9f3c@secrets-password.invalid/");
        client.GetAsync("https://secrets-query.invalid/search?key=OUTBOUNDLENS_CANARY_SECRET_9f3c");
        client.GetAsync("https://secrets-path.invalid/keys/OUTBOUNDLENS_CANARY_SECRET_9f3c");
        client.PostAsync("https://hooks.slack.com/services/T000/B000/OUTBOUNDLENS_CANARY_SECRET_9f3c", null);
        client.GetAsync($"https://secrets-literal-part.invalid/{id}?token=OUTBOUNDLENS_CANARY_SECRET_9f3c");
        client.GetAsync($"https://secrets-variable-part.invalid/{PathPart}");
        client.PostAsync("https://secrets-argument.invalid/", new StringContent("OUTBOUNDLENS_CANARY_SECRET_9f3c"));
        client.BaseAddress = new Uri(configuration["Hooks:token=OUTBOUNDLENS_CANARY_SECRET_9f3c"]);
    }
}

public sealed class Client_OUTBOUNDLENS_CANARY_SECRET_9f3c
{
    public void Call_OUTBOUNDLENS_CANARY_SECRET_9f3c(HttpClient client)
    {
        client.GetAsync("https://secrets-names.invalid/");
    }
}
