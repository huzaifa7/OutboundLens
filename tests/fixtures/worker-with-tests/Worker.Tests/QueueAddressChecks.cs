using Shared.Library;

namespace Worker.Tests;

/// <summary>Framework-free checks: the fixture deliberately has no test package references.</summary>
public static class QueueAddressChecks
{
    public static bool NameIsLastSegment() => new QueueAddress("amqp://queue.invalid:5672/orders").Name == "orders";
}
