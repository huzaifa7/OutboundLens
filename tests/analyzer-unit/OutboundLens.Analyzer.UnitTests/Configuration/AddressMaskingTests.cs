namespace OutboundLens.Analyzer.UnitTests.Configuration;

/// <summary>Discovery rules section 6: URLs, service addresses, hosts, lists and shares.</summary>
public sealed class AddressMaskingTests
{
    [Theory]
    [InlineData("https://api.invalid", "https://api.invalid")]
    [InlineData("https://api.invalid:8443/v1/orders/", "https://api.invalid:8443/v1/orders/")]
    [InlineData("https://CANARY@api.invalid/v1", "https://***@api.invalid/v1")]
    [InlineData("https://user:CANARY@api.invalid", "https://***@api.invalid")]
    [InlineData("https://user:p@CANARY@api.invalid", "https://***@api.invalid")]
    [InlineData("https://api.invalid/v1?key=CANARY", "https://api.invalid/v1?***")]
    [InlineData("https://api.invalid?CANARY", "https://api.invalid?***")]
    [InlineData("https://api.invalid/v1#CANARY", "https://api.invalid/v1#***")]
    [InlineData("https://api.invalid/?a=CANARY#CANARY", "https://api.invalid/?***#***")]
    [InlineData("wss://api.invalid/socket", "wss://api.invalid/socket")]
    public void A_url_keeps_scheme_host_port_and_ordinary_segments(string value, string expected)
    {
        Assert.Equal(expected, Masked.Value(value));
    }

    [Theory]
    [InlineData("abcdefghij1234567890", "***")] // 20 characters, letters and digits
    [InlineData("abcdefghij123456789", "abcdefghij123456789")] // 19
    [InlineData("abcdefghijklmnopqrstuvwxyzabcdef", "***")] // 32 letters
    [InlineData("abcdefghijklmnopqrstuvwxyzabcde", "abcdefghijklmnopqrstuvwxyzabcde")] // 31
    [InlineData("%61bcdefghij1234567890", "***")] // decodes to 20
    [InlineData("%61%62%63%64%65%66%67", "%61%62%63%64%65%66%67")] // long only before decoding
    public void Token_like_path_segments_are_masked(string segment, string shown)
    {
        Assert.Equal($"https://api.invalid/v1/{shown}/end", Masked.Value($"https://api.invalid/v1/{segment}/end"));
    }

    [Theory]
    [InlineData("Alerts:WebhookUrl", "https://chat.invalid/services/T00/B00/CANARY", "https://chat.invalid/***")]
    [InlineData("Alerts:SlackHooks:Url", "https://chat.invalid/services/CANARY", "https://chat.invalid/***")]
    [InlineData("Alerts:Url", "https://hooks.chat.invalid/services/CANARY", "https://hooks.chat.invalid/***")]
    [InlineData("Alerts:Url", "https://webhook.invalid/CANARY?x=1", "https://webhook.invalid/***?***")]
    [InlineData("Alerts:Url", "https://discord.com/api/webhooks/123/CANARY", "https://discord.com/api/webhooks/***")]
    [InlineData("Alerts:Url", "https://chat.invalid/Webhook/CANARY/more", "https://chat.invalid/Webhook/***")]
    public void Webhook_paths_are_masked(string key, string value, string expected)
    {
        Assert.Equal(expected, Masked.Value(value, key));
    }

    [Fact]
    public void A_webhook_url_without_a_path_is_unchanged()
    {
        Assert.Equal("https://hooks.invalid", Masked.Value("https://hooks.invalid"));
    }

    [Theory]
    [InlineData("https://acc0123456789012345678901234567890.invalid/x", "https://***.invalid/x")]
    [InlineData("https://abcdefghijklmnopqrstuvwxyzabcdefgh.invalid", "https://abcdefghijklmnopqrstuvwxyzabcdefgh.invalid")]
    public void A_long_mixed_part_of_a_host_name_is_masked(string value, string expected)
    {
        Assert.Equal(expected, Masked.Value(value));
    }

    [Theory]
    [InlineData("amqp://user:CANARY@mq.invalid:5672/orders", "amqp://***@mq.invalid:5672/orders")]
    [InlineData("mongodb://u:CANARY@a.invalid:27017,b.invalid:27017/db?x=CANARY", "mongodb://***@a.invalid:27017,b.invalid:27017/db?***")]
    [InlineData("redis://:CANARY@cache.invalid:6379", "redis://***@cache.invalid:6379")]
    [InlineData("s3://bucket.invalid/orders", "s3://bucket.invalid/orders")]
    [InlineData("abfss://container@account.invalid/x", "abfss://***@account.invalid/x")]
    public void Service_and_storage_addresses_follow_the_url_rules(string value, string expected)
    {
        Assert.Equal(expected, Masked.Value(value, "Setting"));
    }

    [Theory]
    [InlineData("Db:Host", "db.invalid:1433", "db.invalid:1433")]
    [InlineData("Db:Host", "user:CANARY@db.invalid:1433", "***@db.invalid:1433")]
    [InlineData("Db:Host", "CANARY@db.invalid", "***@db.invalid")]
    [InlineData("Db:Host", "db.invalid:1433/CANARY", "db.invalid:1433***")]
    [InlineData("Db:Host", "db.invalid:1433;CANARY", "db.invalid:1433***")]
    public void A_host_keeps_only_host_and_port(string key, string value, string expected)
    {
        Assert.Equal(expected, Masked.Value(value, key));
    }

    [Fact]
    public void Each_address_in_a_list_is_masked_separately()
    {
        Assert.Equal(
            ["***@k1.invalid:9092", "***@k2.invalid:9092"],
            Masked.All("Kafka:Brokers", "u:CANARY@k1.invalid:9092,u:CANARY@k2.invalid:9092").Select(f => f.MaskedValue));
        Assert.Equal(
            ["https://***@a.invalid", "https://b.invalid?***"],
            Masked.All("Api:Url", "https://CANARY@a.invalid;https://b.invalid?k=CANARY").Select(f => f.MaskedValue));
    }

    [Theory]
    [InlineData("\\\\files.invalid\\archive", "\\\\files.invalid\\archive")]
    [InlineData("\\\\files.invalid\\archive\\CANARY\\deeper", "\\\\files.invalid\\archive\\***")]
    public void A_share_keeps_the_server_and_share_name(string value, string expected)
    {
        Assert.Equal(expected, Masked.Value(value, "Setting"));
    }

    [Theory]
    [InlineData("Api:Url", "https://")]
    [InlineData("Api:Url", "https://CANARY host/x")]
    [InlineData("Api:Url", "https://[CANARY")]
    [InlineData("Api:Url", "https://user:123/CANARY@api.invalid")]
    [InlineData("Setting", "https://api.invalid:CANARY")]
    [InlineData("Setting", "redis://user:pa/CANARY@cache.invalid")]
    [InlineData("Db:Host", "user:12,CANARY@db.invalid")]
    [InlineData("Db:Host", "user:pa ss@CANARY")]
    public void An_address_that_cannot_be_parsed_confidently_is_masked_whole(string key, string value)
    {
        var finding = Masked.One(key, value);

        Assert.Equal(("unknown", "inferred", "***"), (finding.Kind, finding.Status, finding.MaskedValue));
    }

    [Theory]
    [InlineData("Api:Url")]
    [InlineData("ConnectionStrings:Db")]
    public void An_overlong_value_under_an_endpoint_key_is_reported_masked(string key)
    {
        var finding = Masked.One(key, "https://api.invalid/" + new string('a', 8200));

        Assert.Equal(("unknown", "inferred", "***"), (finding.Kind, finding.Status, finding.MaskedValue));
    }

    [Theory]
    [InlineData("https://api.invalid/")]
    [InlineData("\\\\files.invalid\\share\\")]
    [InlineData("Server=db.invalid;Password=")]
    public void An_overlong_value_that_begins_like_an_address_is_reported_masked(string start)
    {
        Assert.Equal("***", Masked.Value(start + new string('a', 8200), "Setting"));
    }

    [Theory]
    [InlineData("Setting", "")]
    [InlineData("Certificate", "MIIC")]
    public void A_long_blob_under_an_ordinary_key_is_not_reported(string key, string start)
    {
        Assert.Empty(Masked.All(key, start + new string('a', 8200)));
    }
}
