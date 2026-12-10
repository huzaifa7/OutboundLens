using System;
using System.Net.Http;

namespace SourceSample;

public static class Client
{
    private const string Address = "https://navigation.invalid/";

    public static void Configure(HttpClient client)
    {
        client.BaseAddress = new Uri(Address);
    }
}
