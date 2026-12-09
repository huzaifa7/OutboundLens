using OutboundLens.Analyzer.Core.Protocol;

namespace OutboundLens.Analyzer.UnitTests.Configuration;

/// <summary>Discovery rules section 5 (FR-011, FR-012, FR-012a).</summary>
public sealed class ReferenceTests
{
    private static (string Type, string? Name)[] References(ConfigurationFinding finding) =>
        [.. finding.References!.Select(r => (r.Type, r.Name))];

    [Theory]
    [InlineData("%API_URL%", "environment_variable", "API_URL")]
    [InlineData("${API_URL}", "environment_variable", "API_URL")]
    [InlineData("$(ApiUrl)", "environment_variable", "ApiUrl")]
    [InlineData("#{Api.Url}#", "placeholder", "Api.Url")]
    [InlineData("{{api-url}}", "placeholder", "api-url")]
    [InlineData("{{ api_url }}", "placeholder", "api_url")]
    [InlineData("__ApiUrl__", "placeholder", "ApiUrl")]
    [InlineData("<your-api-url>", "placeholder", null)]
    [InlineData("@Microsoft.KeyVault(SecretUri=https://v.vault.azure.net/secrets/a)", "secret_store", "Key Vault reference")]
    [InlineData("{vault:hcv/shop/api}", "secret_store", "Key Vault reference")]
    [InlineData("https://shop.vault.azure.net/secrets/ApiUrl/0123", "secret_store", "Key Vault reference")]
    public void Every_form_is_unresolved_with_its_type(string value, string type, string? name)
    {
        var finding = Masked.One("Api:Url", value);

        Assert.Equal("unresolved", finding.Status);
        Assert.Equal("unknown", finding.Kind);
        Assert.Equal("Url", finding.Label);
        Assert.Equal([(type, name)], References(finding));
        Assert.False(finding.IsLocal);
    }

    [Theory]
    [InlineData("%API_URL%", "%API_URL%")]
    [InlineData("${API_URL}", "${API_URL}")]
    [InlineData("$(ApiUrl)", "$(ApiUrl)")]
    [InlineData("#{ApiUrl}#", "#{ApiUrl}#")]
    [InlineData("{{ApiUrl}}", "{{ApiUrl}}")]
    [InlineData("__ApiUrl__", "__ApiUrl__")]
    [InlineData("<anything at all>", "<***>")]
    [InlineData("{vault:hcv/shop/api}", "{Key Vault reference}")]
    public void The_value_shows_only_the_form_and_the_name(string value, string shown)
    {
        Assert.Equal(shown, Masked.Value(value));
    }

    [Theory]
    [InlineData("https://${API_HOST}/v1", "web_address", "https://${API_HOST}/v1")]
    [InlineData("https://%TENANT%.shop.invalid/v1", "web_address", "https://%TENANT%.shop.invalid/v1")]
    [InlineData("amqp://{{BrokerHost}}:5672/orders", "service_uri", "amqp://{{BrokerHost}}:5672/orders")]
    [InlineData("Server=#{DbServer}#;Database=Shop", "connection_string", "Server=#{DbServer}#;Database=Shop")]
    [InlineData("$(DbHost):5432", "host_port", "$(DbHost):5432")]
    [InlineData(@"\\__FileServer__\drop", "storage_endpoint", @"\\__FileServer__\drop")]
    public void A_referenced_destination_is_unresolved_but_keeps_its_kind(string value, string kind, string shown)
    {
        var finding = Masked.One("Api:Url", value);

        Assert.Equal("unresolved", finding.Status);
        Assert.Equal(kind, finding.Kind);
        Assert.Equal(shown, finding.MaskedValue);
        Assert.Single(finding.References!);
    }

    [Theory]
    [InlineData("https://api.shop.invalid/${Version}/orders", "https://api.shop.invalid/${Version}/orders", "Version")]
    [InlineData("https://api.shop.invalid:${PORT}/orders", "https://api.shop.invalid:${PORT}/orders", "PORT")]
    [InlineData("Server=db.invalid;Database=%DB_NAME%", "Server=db.invalid;Database=%DB_NAME%", "DB_NAME")]
    public void A_literal_destination_is_a_dependency_that_lists_its_references(string value, string shown, string name)
    {
        var finding = Masked.One("Api:Url", value);

        Assert.Equal("confirmed", finding.Status);
        Assert.Equal(shown, finding.MaskedValue);
        Assert.Equal(name, Assert.Single(finding.References!).Name);
    }

    [Theory]
    [InlineData("Server=db.invalid;Password=${SecretName}")]
    [InlineData("https://api.invalid/orders?key=${SecretName}")]
    [InlineData("https://${SecretName}@api.invalid/orders")]
    [InlineData("https://chat.invalid/webhooks/${SecretName}")]
    [InlineData("cache.invalid:6379,password=${SecretName}")]
    public void A_reference_in_a_masked_position_has_no_name(string value)
    {
        var finding = Masked.One("Api:Url", value);

        Assert.Equal("confirmed", finding.Status);
        Assert.Equal([("environment_variable", (string?)null)], References(finding));
        Assert.DoesNotContain("SecretName", finding.MaskedValue + finding.Label, StringComparison.Ordinal);
    }

    [Theory]
    [InlineData("${API_URL:-https://fallback-secret.invalid}")]
    [InlineData("${API_URL:fallback-secret}")]
    [InlineData("${API_URL-fallback-secret}")]
    [InlineData("${API_URL:=${OTHER:-fallback-secret}}")]
    [InlineData("{{ API_URL | default \"fallback-secret\" }}")]
    [InlineData("#{API_URL | fallback-secret}#")]
    public void A_default_is_discarded(string value)
    {
        var finding = Masked.One("Api:Url", value);

        Assert.Equal("unresolved", finding.Status);
        Assert.Equal("API_URL", Assert.Single(finding.References!).Name);
        Assert.DoesNotContain("fallback", finding.MaskedValue, StringComparison.Ordinal);
    }

    [Theory]
    [InlineData("<SecretValue>")]
    [InlineData("%A_name_that_goes_on_and_on_and_on_and_on_and_on_and_on_and_on_and_on%")]
    [InlineData("#{has spaces SecretValue}#")]
    [InlineData("$(SecretValue/with+symbols)")]
    [InlineData("{{Secreta1b2c3d4e5f6g7h8i9j0}}")]
    public void A_name_that_might_be_a_secret_is_omitted(string value)
    {
        var finding = Masked.One("Api:Url", value);

        Assert.Null(Assert.Single(finding.References!).Name);
        Assert.DoesNotContain("Secret", finding.MaskedValue + finding.Label, StringComparison.Ordinal);
        Assert.DoesNotContain("goes_on", finding.MaskedValue, StringComparison.Ordinal);
    }

    [Theory]
    [InlineData("Greeting", "%USERNAME%")]
    [InlineData("Logging:Template", "{{message}}")]
    [InlineData("Paths:Data", "${HOME}/data")]
    [InlineData("Help:Text", "<enter a value>")]
    public void A_reference_that_nothing_marks_as_an_endpoint_is_not_reported(string key, string value)
    {
        Assert.Empty(Masked.All(key, value));
    }

    [Theory]
    [InlineData("https://${HOST}/orders")]
    [InlineData("Server=${HOST};Database=Shop")]
    public void A_url_or_connection_string_is_reported_under_any_key(string value)
    {
        Assert.Equal("unresolved", Masked.One("Something", value).Status);
    }

    [Fact]
    public void A_reference_followed_by_text_under_an_endpoint_key_is_unresolved()
    {
        var finding = Masked.One("Api:BaseUrl", "${BASE}/orders/secret-path");

        Assert.Equal("unresolved", finding.Status);
        Assert.Equal("${BASE}***", finding.MaskedValue);
    }

    [Theory]
    [InlineData("https://api.invalid/a%20b%20c")]
    [InlineData("https://api.invalid/caf%C3%A9")]
    [InlineData("Section__Key__Name.invalid")]
    public void Ordinary_text_is_not_taken_for_a_reference(string value)
    {
        Assert.Null(Assert.Single(Masked.All("Api:Url", value)).References);
    }

    [Fact]
    public void Each_entry_of_a_list_keeps_its_own_references()
    {
        var findings = Masked.All("Kafka:BootstrapServers", "${BROKER_1}:9092,kafka-2.invalid:9092");

        Assert.Equal(["unresolved", "confirmed"], findings.Select(f => f.Status));
        Assert.Equal("BROKER_1", Assert.Single(findings[0].References!).Name);
        Assert.Null(findings[1].References);
    }
}
