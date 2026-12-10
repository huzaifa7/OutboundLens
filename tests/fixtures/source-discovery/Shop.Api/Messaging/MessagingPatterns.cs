using Amazon.SQS;
using Azure.Messaging.EventHubs.Consumer;
using Azure.Messaging.EventHubs.Producer;
using Azure.Messaging.ServiceBus;
using Confluent.Kafka;
using RabbitMQ.Client;

namespace Shop.Api.Messaging;

public sealed class Brokers(string rabbitHost)
{
    public void Connect()
    {
        var rabbit = new ConnectionFactory { HostName = "rabbit.invalid" };
        var dynamicRabbit = new ConnectionFactory { HostName = rabbitHost };
        var bus = new ServiceBusClient("shop.servicebus.invalid", null);
        var producer = new EventHubProducerClient("events.servicebus.invalid", "orders", null);
        var consumer = new EventHubConsumerClient("$Default", "events.servicebus.invalid", "orders", null);
        var kafka = new ProducerConfig { BootstrapServers = "kafka-1.invalid:9092,kafka-2.invalid:9092" };
        var sqs = new AmazonSQSConfig { ServiceURL = "https://sqs.invalid" };
    }
}
