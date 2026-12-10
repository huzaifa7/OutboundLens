// A sample input for source discovery. It is never built: the packages it names are not referenced.
using Microsoft.EntityFrameworkCore;
using Shop.Api;

var builder = WebApplication.CreateBuilder(args);

builder.Services.AddHttpClient("payments", client => client.BaseAddress = new Uri("https://payments.invalid/v2/"));
builder.Services.AddDbContext<OrdersContext>(o => o.UseSqlServer("Server=sql.invalid;Database=Orders;Integrated Security=true"));
builder.Services.AddDbContext<ReportsContext>(o => o.UseNpgsql(builder.Configuration.GetConnectionString("Reports")));
builder.Services.AddStackExchangeRedisCache(o => o.Configuration = "redis.invalid:6379");

builder.Build().Run();
