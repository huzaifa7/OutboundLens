using System;
using System.Net.Http;

namespace Shop.Cli;

public sealed class FeedClient
{
    private readonly HttpClient _client = new() { BaseAddress = new Uri("https://feed.invalid/") };
}
