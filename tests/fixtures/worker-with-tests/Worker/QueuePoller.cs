using Shared.Library;

namespace Worker;

public sealed class QueuePoller(IConfiguration configuration, ILogger<QueuePoller> logger) : BackgroundService
{
    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        var queue = new QueueAddress(configuration["Queue:Endpoint"] ?? "amqp://queue.invalid:5672/orders");
        while (!stoppingToken.IsCancellationRequested)
        {
            logger.LogInformation("Polling {Queue}", queue.Name);
            await Task.Delay(TimeSpan.FromSeconds(30), stoppingToken);
        }
    }
}
