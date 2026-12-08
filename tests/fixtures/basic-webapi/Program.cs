// Fixture input for OutboundLens: an orders API that calls an upstream HTTP API and uses a database
// connection string from configuration. All values are synthetic.
var builder = WebApplication.CreateBuilder(args);

var ordersApi = builder.Configuration["OrdersApi:BaseUrl"] ?? "https://orders.example.com/";
builder.Services.AddHttpClient("orders", client => client.BaseAddress = new Uri(ordersApi));

var app = builder.Build();

app.MapGet("/health", () => Results.Ok("ok"));

app.MapGet("/orders/{id}", async (string id, IHttpClientFactory clients) =>
{
    var client = clients.CreateClient("orders");
    return Results.Text(await client.GetStringAsync($"orders/{Uri.EscapeDataString(id)}"));
});

app.MapGet("/db", (IConfiguration configuration) =>
    Results.Ok(configuration.GetConnectionString("OrdersDb") is null ? "missing" : "configured"));

app.Run();
