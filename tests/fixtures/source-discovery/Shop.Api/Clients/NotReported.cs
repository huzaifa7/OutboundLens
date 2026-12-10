namespace Shop.Api.Clients;

public static class NotReported
{
    // See https://wiki.invalid/clients for how this works.
    public static async Task RunAsync(HttpClient client)
    {
        var unused = new HttpClient();
        await client.GetAsync("api/relative");
        var message = "Read https://docs.invalid/help for more.";
        var inboundUrls = "http://localhost:5000";
    }
}
