using OutboundLens.Analyzer.Core.Protocol;

namespace OutboundLens.Analyzer.UnitTests.Source;

/// <summary>Spec FR-017 and research R8: which occurrences are the same destination.</summary>
public sealed class GroupKeyTests
{
    private const string Usings = """
        using System;
        using System.Net.Http;
        using Microsoft.Data.SqlClient;
        using StackExchange.Redis;
        using Npgsql;

        """;

    private static IReadOnlyList<SourceFinding> Find(string body) => SourceHarness.Find(
        Usings + $$"""
        class App
        {
            void Run(HttpClient client, dynamic configuration, string a, string b)
            {
                {{body}}
            }
        }
        """);

    private static (SourceFinding First, SourceFinding Second) Two(string body)
    {
        var findings = Find(body);
        Assert.Equal(2, findings.Count);
        return (findings[0], findings[1]);
    }

    private static (SourceFinding, SourceFinding) Urls(string first, string second) =>
        Two($"""
            client.GetAsync("{first}");
            client.GetAsync("{second}");
            """);

    private static (SourceFinding, SourceFinding) Databases(string first, string second) =>
        Two($"""
            new SqlConnection("{first}");
            new SqlConnection("{second}");
            """);

    private static void Same((SourceFinding First, SourceFinding Second) pair) =>
        Assert.Equal(pair.First.GroupKey, pair.Second.GroupKey);

    private static void Different((SourceFinding First, SourceFinding Second) pair) =>
        Assert.NotEqual(pair.First.GroupKey, pair.Second.GroupKey);

    [Theory]
    [InlineData("https://orders.invalid/v1", "https://orders.invalid/v1")]
    [InlineData("https://orders.invalid/v1", "HTTPS://Orders.Invalid/v1")]
    [InlineData("https://orders.invalid/v1", "https://orders.invalid:443/v1")]
    [InlineData("http://orders.invalid/v1", "http://orders.invalid:80/v1")]
    [InlineData("https://orders.invalid/v1", "https://orders.invalid/v1/")]
    [InlineData("https://orders.invalid", "https://orders.invalid/")]
    [InlineData("https://orders.invalid/v1", "https://someone:secret@orders.invalid/v1")]
    [InlineData("https://one:first@orders.invalid/v1", "https://two:second@orders.invalid/v1")]
    public void Ways_of_writing_one_address_are_one_destination(string first, string second) => Same(Urls(first, second));

    [Theory]
    [InlineData("https://orders.invalid/v1", "https://orders.invalid/v2")]
    [InlineData("https://orders.invalid/v1", "https://orders.invalid/V1")]
    [InlineData("https://orders.invalid/v1", "http://orders.invalid/v1")]
    [InlineData("https://orders.invalid/v1", "https://orders.invalid:8443/v1")]
    [InlineData("https://orders.invalid/v1", "https://billing.invalid/v1")]
    public void Different_addresses_stay_apart(string first, string second) => Different(Urls(first, second));

    [Theory]
    [InlineData("Server=db.invalid;Database=shop;Password=one", "Database=shop;Server=DB.invalid;Password=two;Encrypt=true")]
    [InlineData("Server=db.invalid;Database=shop", "Data Source=tcp:db.invalid,1433;Initial Catalog=shop")]
    public void Connection_strings_with_the_same_server_port_and_database_are_one_destination(string first, string second) =>
        Same(Databases(first, second));

    [Theory]
    [InlineData("Server=db.invalid;Database=shop", "Server=db.invalid;Database=billing")]
    [InlineData("Server=db.invalid;Database=shop", "Server=other.invalid;Database=shop")]
    [InlineData("Server=db.invalid;Database=shop", "Server=db.invalid,1500;Database=shop")]
    [InlineData("Server=db.invalid;Database=shop", "Server=db.invalid;Port=6000;Database=shop")]
    public void Connection_strings_for_other_servers_or_databases_stay_apart(string first, string second) =>
        Different(Databases(first, second));

    [Fact]
    public void The_same_address_with_another_status_is_another_group() =>
        Different(Two("""
            client.GetAsync("https://orders.invalid/");
            var ordersUrl = "https://orders.invalid/";
            """));

    [Fact]
    public void Unresolved_references_to_one_key_are_one_group() =>
        Same(Two("""
            client.BaseAddress = new Uri(configuration["Orders:Url"]);
            client.BaseAddress = new Uri(configuration["Orders:Url"]);
            """));

    [Fact]
    public void Unresolved_references_to_different_keys_stay_apart() =>
        Different(Two("""
            client.BaseAddress = new Uri(configuration["Orders:Url"]);
            client.BaseAddress = new Uri(configuration["Billing:Url"]);
            """));

    [Fact]
    public void A_key_and_a_variable_of_the_same_name_stay_apart() =>
        Different(Two("""
            client.BaseAddress = new Uri(configuration["ORDERS_URL"]);
            client.BaseAddress = new Uri(Environment.GetEnvironmentVariable("ORDERS_URL"));
            """));

    [Fact]
    public void The_same_key_used_for_different_things_stays_apart() =>
        Different(Two("""
            client.BaseAddress = new Uri(configuration["Shared:Address"]);
            ConnectionMultiplexer.Connect(configuration["Shared:Address"]);
            """));

    [Fact]
    public void Unresolved_references_without_a_name_are_never_grouped() =>
        Different(Two("""
            client.BaseAddress = new Uri(a);
            client.BaseAddress = new Uri(a);
            """));

    [Fact]
    public void Values_that_cannot_be_read_are_never_grouped() =>
        Different(Two("""
            new SqlConnection("something unreadable");
            new SqlConnection("something else");
            """));
}
