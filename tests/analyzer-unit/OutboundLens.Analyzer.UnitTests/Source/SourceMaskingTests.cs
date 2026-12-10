using System.Text.Json;
using OutboundLens.Analyzer.Core.Protocol;

namespace OutboundLens.Analyzer.UnitTests.Source;

/// <summary>User Story 5: no secret written in source leaves the analyzer.</summary>
public sealed class SourceMaskingTests
{
    private const string Canary = "OUTBOUNDLENS_CANARY_SECRET_9f3c";

    private const string Usings = """
        using System;
        using System.Net.Http;
        using Microsoft.Data.SqlClient;
        using StackExchange.Redis;

        """;

    /// <summary>Scans one method body, checks that nothing leaks, and returns what was found.</summary>
    private static IReadOnlyList<SourceFinding> Scan(string body, string members = "", string type = "App", string method = "Run")
    {
        var findings = SourceHarness.Find(
            Usings + $$"""
            class {{type}}
            {
                {{members}}

                void {{method}}(HttpClient client, string id)
                {
                    {{body}}
                }
            }
            """);

        Assert.DoesNotContain(Canary, JsonSerializer.Serialize(findings), StringComparison.OrdinalIgnoreCase);
        return findings;
    }

    [Theory]
    [InlineData($"Server=sql.invalid;Database=orders;User Id=shop;Password={Canary}")]
    [InlineData($"Server=sql.invalid;Database=orders;Uid={Canary};Pwd={Canary}")]
    [InlineData($"Server=sql.invalid;Database=orders;Access Token={Canary}")]
    [InlineData($"Server=sql.invalid;Database=orders;Password='{Canary};more'")]
    [InlineData($"Server=sql.invalid;Database=orders;SomethingElse={Canary}")]
    public void Connection_string_credentials_are_masked(string connectionString)
    {
        var finding = Assert.Single(Scan($"""var db = new SqlConnection("{connectionString}");"""));

        Assert.Contains("sql.invalid", finding.MaskedValue, StringComparison.Ordinal);
    }

    [Fact]
    public void Cache_connection_string_passwords_are_masked()
    {
        var finding = Assert.Single(Scan($"""ConnectionMultiplexer.Connect("redis.invalid:6379,password={Canary}");"""));

        Assert.Contains("redis.invalid", finding.MaskedValue, StringComparison.Ordinal);
    }

    [Theory]
    [InlineData($"https://{Canary}@api.invalid/v1")]
    [InlineData($"https://user:{Canary}@api.invalid/v1")]
    [InlineData($"https://api.invalid/v1?key={Canary}")]
    [InlineData($"https://api.invalid/v1?q=1&{Canary}=2")]
    [InlineData($"https://api.invalid/v1#{Canary}")]
    [InlineData($"https://api.invalid/keys/{Canary}/items")]
    [InlineData($"https://hooks.slack.com/services/T000/B000/{Canary}")]
    [InlineData($"https://api.invalid/webhooks/{Canary}")]
    public void Url_secrets_are_masked(string url)
    {
        var finding = Assert.Single(Scan($"""client.GetAsync("{url}");"""));

        Assert.StartsWith("https://", finding.MaskedValue, StringComparison.Ordinal);
    }

    [Fact]
    public void A_secret_in_the_literal_part_of_an_interpolated_string_is_masked() =>
        Assert.Single(Scan($$"""client.GetAsync($"https://api.invalid/{id}?key={{Canary}}");"""));

    [Fact]
    public void A_secret_held_in_a_constant_used_in_an_interpolated_string_is_masked() =>
        Assert.Single(Scan(
            """client.GetAsync($"https://api.invalid/{Part}/items");""",
            members: $"""const string Part = "{Canary}";"""));

    [Fact]
    public void A_secret_joined_on_to_a_url_is_masked() =>
        Assert.Single(Scan(
            """client.GetAsync("https://api.invalid/items?key=" + Part);""",
            members: $"""static readonly string Part = "{Canary}";"""));

    [Theory]
    [InlineData($"""new SqlConnection("{Canary}");""")]
    [InlineData($"""new SqlConnection("{Canary} is not a connection string");""")]
    public void A_literal_that_cannot_be_read_is_hidden_completely_and_is_only_inferred(string body)
    {
        var finding = Assert.Single(Scan(body));

        Assert.Equal("***", finding.MaskedValue);
        Assert.Equal("inferred", finding.Status);
        Assert.Equal("unknown", finding.LiteralType);
    }

    [Fact]
    public void A_secret_like_type_or_member_name_is_masked()
    {
        var finding = Assert.Single(Scan(
            """client.GetAsync("https://api.invalid/");""",
            type: $"Client_{Canary}",
            method: $"Call_{Canary}"));

        Assert.Equal("***", finding.ContainingType);
        Assert.Equal("***", finding.ContainingMember);
    }

    [Theory]
    [InlineData($"""configuration["https://{Canary}@hooks.invalid"]""")]
    [InlineData($"""configuration["Hooks:token={Canary}"]""")]
    [InlineData($"""Environment.GetEnvironmentVariable("https://x.invalid/{Canary}")""")]
    public void A_key_or_variable_name_that_is_not_plainly_a_name_is_left_out(string expression)
    {
        var finding = Assert.Single(Scan($"client.BaseAddress = new Uri({expression});", members: "dynamic configuration;"));

        Assert.Equal("unresolved", finding.Status);
        Assert.Null(finding.Reference!.Name);
    }

    [Fact]
    public void The_fallback_of_an_unresolved_destination_is_never_shown()
    {
        var findings = Scan(
            """client.BaseAddress = new Uri(Environment.GetEnvironmentVariable("API_URL") ?? Fallback);""",
            members: $"""const string Fallback = "https://api.invalid/{Canary}";""");

        var use = Assert.Single(findings, f => f.PatternId == "http.baseAddress");
        Assert.Equal(string.Empty, use.MaskedValue);
        Assert.Equal("API_URL", use.Reference!.Name);
    }

    [Theory]
    [InlineData($"""client.PostAsync("https://api.invalid/", new StringContent("{Canary}"));""")]
    [InlineData($"""client.GetStringAsync("https://api.invalid/"); client.DefaultRequestHeaders.Add("X-Key", "{Canary}");""")]
    [InlineData($$"""var r = new HttpRequestMessage(HttpMethod.Get, "https://api.invalid/") { Content = new StringContent("{{Canary}}") };""")]
    public void Arguments_other_than_the_destination_are_never_read(string body)
    {
        var finding = Assert.Single(Scan(body));

        Assert.Equal("https://api.invalid/", finding.MaskedValue);
    }

    [Fact]
    public void Comments_and_documentation_are_never_returned() =>
        Assert.Single(Scan($"""
            // https://api.invalid/{Canary}
            /* Password={Canary} */
            client.GetAsync("https://api.invalid/"); // {Canary}
            """,
            members: $"""
            /// <summary>https://api.invalid/{Canary}</summary>
            int unused;
            """));

    [Fact]
    public void Broken_code_does_not_leak_its_text()
    {
        using var harness = new SourceHarness();
        harness.Add("Broken.cs", $$"""
            using System.Net.Http;
            class Broken {
                void Run(HttpClient client) {
                    client.GetAsync("https://api.invalid/?key={{Canary}}");
                    var x = "{{Canary}}
                    )) {{Canary}} (( ;
            """).Scan();

        Assert.DoesNotContain(Canary, JsonSerializer.Serialize(harness.Findings), StringComparison.OrdinalIgnoreCase);
        Assert.DoesNotContain(Canary, JsonSerializer.Serialize(harness.Diagnostics), StringComparison.OrdinalIgnoreCase);
    }
}
