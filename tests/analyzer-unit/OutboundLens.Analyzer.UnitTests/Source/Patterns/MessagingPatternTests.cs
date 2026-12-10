namespace OutboundLens.Analyzer.UnitTests.Source.Patterns;

/// <summary>One detecting and one non-detecting case per messaging pattern (source-discovery-rules.md section 3).</summary>
public sealed class MessagingPatternTests
{
    private const string Bus = "\"Endpoint=sb://bus.servicebus.invalid/;SharedAccessKeyName=a;SharedAccessKey=b\"";

    [Theory]
    [InlineData("RabbitMQ.Client", "var x = new ConnectionFactory { HostName = \"rabbit.invalid\" };", "msg.rabbit", "ConnectionFactory.HostName")]
    [InlineData("RabbitMQ.Client", "var x = new ConnectionFactory(); x.HostName = \"rabbit\";", "msg.rabbit", "ConnectionFactory.HostName")]
    [InlineData("RabbitMQ.Client", "var x = new ConnectionFactory { Uri = new Uri(\"amqp://rabbit.invalid\") };", "msg.rabbit", "ConnectionFactory.Uri")]
    [InlineData("Azure.Messaging.ServiceBus", $"var x = new ServiceBusClient({Bus});", "msg.serviceBus", "new ServiceBusClient")]
    [InlineData("Azure.Messaging.ServiceBus", "var x = new ServiceBusClient(\"bus.servicebus.invalid\", credential);", "msg.serviceBus", "new ServiceBusClient")]
    [InlineData("Azure.Messaging.EventHubs.Producer", $"var x = new EventHubProducerClient({Bus});", "msg.eventHubs", "new EventHubProducerClient")]
    [InlineData("Azure.Messaging.EventHubs.Consumer", $"var x = new EventHubConsumerClient(\"group\", {Bus});", "msg.eventHubs", "new EventHubConsumerClient")]
    [InlineData("Confluent.Kafka", "var x = new ProducerConfig { BootstrapServers = \"kafka.invalid:9092\" };", "msg.kafka", "ProducerConfig.BootstrapServers")]
    [InlineData("Confluent.Kafka", "var x = new ConsumerConfig { BootstrapServers = \"kafka.invalid:9092\" };", "msg.kafka", "ConsumerConfig.BootstrapServers")]
    [InlineData("Confluent.Kafka", "var x = new AdminClientConfig(); x.BootstrapServers = \"kafka.invalid:9092\";", "msg.kafka", "AdminClientConfig.BootstrapServers")]
    [InlineData("Confluent.Kafka", "ClientConfig x = new() { BootstrapServers = \"kafka.invalid:9092\" };", "msg.kafka", "ClientConfig.BootstrapServers")]
    [InlineData("Amazon.SQS", "var x = new AmazonSQSConfig { ServiceURL = \"https://sqs.invalid\" };", "msg.sqs", "AmazonSQSConfig.ServiceURL")]
    public void Detects(string import, string code, string patternId, string api) =>
        PatternAssert.Detects($"using System; using {import}; {code}", patternId, "messaging", api);

    [Theory]
    [InlineData("RabbitMQ.Client", "var x = new ConnectionFactory { UserName = \"guest\" };")]
    [InlineData("RabbitMQ.Client", "var x = new OtherFactory { HostName = name };")]
    [InlineData("Azure.Messaging.ServiceBus", "var x = new ServiceBusClient();")]
    [InlineData("Azure.Messaging.EventHubs.Consumer", "var x = new EventHubConsumerClient(\"group\");")]
    [InlineData("Confluent.Kafka", "var x = new ProducerConfig { ClientId = \"orders\" };")]
    [InlineData("Amazon.SQS", "var x = new AmazonSQSConfig { Region = \"eu\" };")]
    public void Reports_nothing(string import, string code) => PatternAssert.ReportsNothing($"using {import}; {code}");

    [Fact]
    public void A_broker_list_gives_one_finding_per_broker_at_the_same_place()
    {
        var findings = SourceHarness.Find(
            "using Confluent.Kafka; var x = new ProducerConfig { BootstrapServers = \"a.invalid:9092,b.invalid:9092\" };");

        Assert.Equal(["a.invalid:9092", "b.invalid:9092"], findings.Select(f => f.MaskedValue));
        Assert.All(findings, f => Assert.Equal("broker_address", f.LiteralType));
        Assert.Single(findings.Select(f => (f.Location.Line, f.Location.Column)).Distinct());
        Assert.Equal(2, findings.Select(f => f.Id).Distinct().Count());
    }

    [Fact]
    public void A_non_literal_host_name_is_reported_as_unresolved()
    {
        var finding = Assert.Single(SourceHarness.Find(
            "using RabbitMQ.Client; class A { object M(string host) => new ConnectionFactory { HostName = host }; }"));

        Assert.Equal("unresolved", finding.Status);
    }
}
