// Fixture input for OutboundLens: a worker that polls a queue endpoint from configuration.
using Worker;

var builder = Host.CreateApplicationBuilder(args);
builder.Services.AddHostedService<QueuePoller>();
builder.Build().Run();
