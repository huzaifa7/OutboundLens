using OutboundLens.Analyzer.Core.Protocol;

namespace OutboundLens.Analyzer.UnitTests.Source;

/// <summary>Which destinations the code states, and what is said about those it does not (FR-011, FR-012).</summary>
public sealed class ValueResolverTests
{
    private const string Url = "https://orders.invalid/v1";

    /// <summary>A client setup whose destination is whatever <paramref name="expression"/> is.</summary>
    private static string Method(string expression, string before = "", string members = "") => $$"""
        using System;
        using System.Net.Http;

        class Orders
        {
            {{members}}

            void Configure(HttpClient client, string parameter)
            {
                {{before}}
                client.BaseAddress = new Uri({{expression}});
            }
        }
        """;

    private static SourceFinding One(string code) => Assert.Single(SourceHarness.Find(code), f => f.PatternId == "http.baseAddress");

    private static void AssertLiteral(SourceFinding finding, string value)
    {
        Assert.Equal("confirmed", finding.Status);
        Assert.Equal("web_address", finding.LiteralType);
        Assert.Equal(value, finding.MaskedValue);
        Assert.Null(finding.Reference);
    }

    private static void AssertUnresolved(SourceFinding finding, string type = "expression", string? name = null)
    {
        Assert.Equal("unresolved", finding.Status);
        Assert.Equal("none", finding.LiteralType);
        Assert.Equal(string.Empty, finding.MaskedValue);
        Assert.Equal(type, finding.Reference?.Type);
        Assert.Equal(name, finding.Reference?.Name);
        Assert.Equal(name ?? "HttpClient.BaseAddress", finding.Label);
    }

    [Theory]
    [InlineData("\"https://orders.invalid/v1\"")]
    [InlineData("\"https://orders.invalid/\\u00761\"")]
    [InlineData("@\"https://orders.invalid/v1\"")]
    [InlineData("\"\"\"https://orders.invalid/v1\"\"\"")]
    [InlineData("\"\"\"\n    https://orders.invalid/v1\n    \"\"\"")]
    [InlineData("(\"https://orders.invalid/v1\")")]
    [InlineData("\"https://orders.invalid\" + \"/v1\"")]
    public void A_literal_however_written_is_read(string expression) => AssertLiteral(One(Method(expression)), Url);

    [Fact]
    public void A_call_split_across_lines_is_located_at_its_destination()
    {
        var finding = One("""
            using System;
            using System.Net.Http;

            var client = new HttpClient();
            client.BaseAddress =
                new Uri(
                    "https://orders.invalid/v1");
            """);

        Assert.Equal(6, finding.Location.Line);
        Assert.Equal(5, finding.Location.Column);
        Assert.Null(finding.DeclaredAt);
    }

    [Fact]
    public void A_constant_from_another_file_is_followed_to_where_it_is_written()
    {
        using var harness = new SourceHarness();
        harness
            .Add("Endpoints.cs", """
                static class Endpoints
                {
                    public const string Orders = "https://orders.invalid/v1";
                }
                """)
            .Add("Client.cs", Method("Endpoints.Orders"))
            .Scan();

        var finding = Assert.Single(harness.Findings);

        AssertLiteral(finding, Url);
        Assert.Equal("Client.cs", finding.Location.FilePath);
        Assert.Equal("Endpoints.cs", finding.DeclaredAt?.FilePath);
        Assert.Equal(3, finding.DeclaredAt?.Line);
    }

    [Theory]
    [InlineData("const string Base = \"https://orders.invalid/v1\";")]
    [InlineData("private readonly string Base = \"https://orders.invalid/v1\";")]
    [InlineData("private static readonly string Base = \"https://orders.invalid/v1\";")]
    public void A_constant_or_a_readonly_field_set_only_where_declared_is_followed(string members)
    {
        var finding = One(Method("Base", members: members));

        AssertLiteral(finding, Url);
        Assert.NotNull(finding.DeclaredAt);
    }

    [Theory]
    [InlineData("private readonly string Base = \"https://orders.invalid/v1\"; Orders(string b) { Base = b; }")]
    [InlineData("private readonly string Base = \"https://orders.invalid/v1\"; Orders(string b) { this.Base = b; }")]
    [InlineData("private readonly string Base = \"https://orders.invalid/v1\"; Orders() { Change(ref Base); } static void Change(ref string s) { }")]
    [InlineData("private string Base = \"https://orders.invalid/v1\";")]
    [InlineData("private static string Base { get; } = \"https://orders.invalid/v1\";")]
    [InlineData("private readonly string Base;")]
    public void A_field_that_could_hold_something_else_is_not_followed(string members) =>
        AssertUnresolved(One(Method("Base", members: members)));

    [Fact]
    public void A_readonly_field_assigned_in_another_part_of_a_partial_type_is_not_followed()
    {
        using var harness = new SourceHarness();
        harness
            .Add("Other.cs", "partial class Orders { Orders(string b) { Base = b; } }")
            .Add("Client.cs", Method("Base", members: "private readonly string Base = \"https://orders.invalid/v1\";")
                .Replace("class Orders", "partial class Orders", StringComparison.Ordinal))
            .Scan();

        AssertUnresolved(Assert.Single(harness.Findings, f => f.PatternId == "http.baseAddress"));
    }

    [Theory]
    [InlineData("var url = \"https://orders.invalid/v1\";")]
    [InlineData("string url = \"https://orders.invalid/v1\";")]
    [InlineData("const string url = \"https://orders.invalid/v1\";")]
    public void A_local_assigned_once_is_followed(string before) => AssertLiteral(One(Method("url", before)), Url);

    [Theory]
    [InlineData("var url = \"https://orders.invalid/v1\"; url = parameter;")]
    [InlineData("var url = \"https://orders.invalid/v1\"; url += parameter;")]
    [InlineData("var url = \"https://orders.invalid/v1\"; Change(ref url); void Change(ref string s) { }")]
    [InlineData("var url = \"https://orders.invalid/v1\"; int.TryParse(parameter, out var n); (url, n) = (parameter, 1);")]
    [InlineData("string url; url = \"https://orders.invalid/v1\";")]
    [InlineData("var url = Build(); string Build() => \"https://orders.invalid/v1\";")]
    public void A_local_that_could_hold_something_else_is_not_followed(string before) =>
        AssertUnresolved(One(Method("url", before)));

    [Theory]
    [InlineData("parameter")]
    [InlineData("Build()")]
    [InlineData("Property")]
    public void A_value_from_elsewhere_is_unresolved_and_names_nothing(string expression) =>
        AssertUnresolved(One(Method(expression, members: "string Build() => \"x\"; string Property => \"x\";")));

    [Theory]
    [InlineData("config[\"Orders:BaseUrl\"]", "configuration_key", "Orders:BaseUrl")]
    [InlineData("builder.Configuration[\"Orders:BaseUrl\"]!", "configuration_key", "Orders:BaseUrl")]
    [InlineData("config[\"Orders:BaseUrl\"] ?? \"https://fallback.invalid\"", "configuration_key", "Orders:BaseUrl")]
    [InlineData("config.GetConnectionString(\"Orders\")", "configuration_key", "ConnectionStrings:Orders")]
    [InlineData("config.GetValue<string>(\"Orders:BaseUrl\")", "configuration_key", "Orders:BaseUrl")]
    [InlineData("config.GetSection(\"Orders:BaseUrl\").Value", "configuration_key", "Orders:BaseUrl")]
    [InlineData("config.GetSection(\"Orders\")[\"BaseUrl\"]", "configuration_key", "Orders:BaseUrl")]
    [InlineData("Environment.GetEnvironmentVariable(\"ORDERS_URL\")", "environment_variable", "ORDERS_URL")]
    [InlineData("System.Environment.GetEnvironmentVariable(\"ORDERS_URL\")!", "environment_variable", "ORDERS_URL")]
    public void A_value_from_configuration_or_the_environment_is_unresolved_and_names_its_source(string expression, string type, string name) =>
        AssertUnresolved(One(Method(expression)), type, name);

    [Fact]
    public void The_source_of_a_local_is_named_too() =>
        AssertUnresolved(
            One(Method("url", "var url = Environment.GetEnvironmentVariable(\"ORDERS_URL\");")),
            "environment_variable",
            "ORDERS_URL");

    [Theory]
    [InlineData("config[parameter]")]
    [InlineData("lookup[\"Orders\"]")]
    [InlineData("config[\"not a plain name\"]")]
    public void A_key_that_is_not_a_plain_literal_name_is_not_shown(string expression) =>
        Assert.Null(One(Method(expression)).Reference?.Name);

    [Theory]
    [InlineData("$\"https://orders.invalid/orders/{parameter}\"", "https://orders.invalid/orders/<***>")]
    [InlineData("\"https://orders.invalid/orders/\" + parameter", "https://orders.invalid/orders/<***>")]
    [InlineData("$\"https://orders.invalid/{parameter}/items/{parameter}\"", "https://orders.invalid/<***>/items/<***>")]
    public void A_literal_host_with_variable_parts_stays_resolved(string expression, string value) =>
        AssertLiteral(One(Method(expression)), value);

    [Fact]
    public void A_constant_inside_an_interpolation_is_filled_in() =>
        AssertLiteral(One(Method("$\"https://{Host}/v1\"", members: "const string Host = \"orders.invalid\";")), Url);

    [Theory]
    [InlineData("$\"https://{parameter}/orders\"")]
    [InlineData("$\"{parameter}/orders\"")]
    [InlineData("\"https://\" + parameter + \".invalid/orders\"")]
    [InlineData("parameter + \"/orders\"")]
    public void A_variable_host_is_unresolved_and_shows_no_part_of_the_address(string expression) =>
        AssertUnresolved(One(Method(expression)));

    [Fact]
    public void A_variable_host_from_the_environment_names_the_variable() =>
        AssertUnresolved(
            One(Method("$\"https://{Environment.GetEnvironmentVariable(\"ORDERS_HOST\")}/v1\"")),
            "environment_variable",
            "ORDERS_HOST");

    /// <summary>The name given to the setting the client's address is read from (classification rules section 9).</summary>
    private static string? SettingName(string expression, string before = "", string members = "")
    {
        var finding = One(Method(expression, before, members));
        Assert.Equal("configuration_key", finding.Reference?.Type);
        return finding.Reference?.Name;
    }

    [Theory]
    [InlineData("config.GetSection(\"Orders\").GetSection(\"Api\")[\"Url\"]", "Orders:Api:Url")]
    [InlineData("config.GetRequiredSection(\"Orders\")[\"Url\"]", "Orders:Url")]
    [InlineData("config.GetSection(\"Orders\").GetRequiredSection(\"Url\").Value", "Orders:Url")]
    [InlineData("config.GetSection(\"Orders\").GetValue<string>(\"Url\")", "Orders:Url")]
    [InlineData("config.GetSection(\"Orders\").GetConnectionString(\"Db\")", "Orders:ConnectionStrings:Db")]
    [InlineData("ConfigurationManager.AppSettings[\"OrdersUrl\"]", "OrdersUrl")]
    [InlineData("ConfigurationManager.ConnectionStrings[\"Orders\"]", "ConnectionStrings:Orders")]
    public void A_setting_is_named_by_its_whole_key_path(string expression, string name) =>
        Assert.Equal(name, SettingName(expression));

    [Fact]
    public void A_section_held_in_a_local_gives_the_whole_path()
    {
        Assert.Equal("Orders:Url", SettingName("section[\"Url\"]", "var section = config.GetSection(\"Orders\");"));
        Assert.Equal("Orders:Api:Url", SettingName(
            "inner[\"Url\"]",
            "var outer = config.GetSection(\"Orders\"); var inner = outer.GetSection(\"Api\");"));
        Assert.Equal("Orders", SettingName("section.Value", "var section = config.GetSection(\"Orders\");"));
    }

    [Theory]
    [InlineData("private readonly IConfigurationSection _section = Startup.Configuration.GetSection(\"Orders\");")]
    [InlineData("private static readonly object _section = Startup.Configuration.GetSection(\"Orders\");")]
    public void A_section_held_in_a_readonly_field_assigned_where_declared_gives_the_whole_path(string members) =>
        Assert.Equal("Orders:Url", SettingName("_section[\"Url\"]", members: members));

    [Theory]
    [InlineData("var section = config.GetSection(\"Orders\"); section = config.GetSection(\"Billing\");", "")]
    [InlineData("var section = config.GetSection(parameter);", "")]
    [InlineData("IConfigurationSection section; section = config.GetSection(\"Orders\");", "")]
    [InlineData("var section = config.GetSection(\"Orders\").GetSection(parameter);", "")]
    [InlineData("", "private IConfigurationSection section = Startup.Configuration.GetSection(\"Orders\");")]
    [InlineData("", "private readonly IConfigurationSection section; Orders(IConfiguration config) { section = config.GetSection(\"Orders\"); }")]
    [InlineData("", "private readonly IConfiguration section; Orders(IConfiguration config) { section = config.GetSection(\"Orders\"); }")]
    [InlineData("", "private IConfigurationSection section { get; set; }")]
    public void A_section_whose_path_cannot_be_established_gives_no_name(string before, string members) =>
        Assert.Null(SettingName("section[\"Url\"]", before, members));

    [Fact]
    public void A_section_passed_in_as_a_parameter_gives_no_name() =>
        Assert.Null(Assert.Single(SourceHarness.Find("""
            using System;
            using System.Net.Http;

            class Orders
            {
                void Configure(HttpClient client, IConfigurationSection section) => client.BaseAddress = new Uri(section["Url"]);
            }
            """)).Reference!.Name);

    [Theory]
    [InlineData("IConfiguration settings")]
    [InlineData("IConfigurationRoot settings")]
    public void A_parameter_declared_as_the_configuration_is_taken_to_be_its_root(string parameter) =>
        Assert.Equal("Orders:Url", Assert.Single(SourceHarness.Find($$"""
            using System;
            using System.Net.Http;

            class Orders
            {
                void Configure(HttpClient client, {{parameter}}) => client.BaseAddress = new Uri(settings["Orders:Url"]);
            }
            """)).Reference!.Name);

    [Fact]
    public void A_member_holding_the_whole_configuration_is_its_root() =>
        Assert.Equal("Orders:Url", SettingName(
            "_config[\"Orders:Url\"]",
            members: "private readonly IConfiguration _config; Orders(IConfiguration config) { _config = config; }"));

    [Theory]
    [InlineData("config.GetSection(parameter)[\"Url\"]")]
    [InlineData("config.GetSection(\"Orders\")[parameter]")]
    [InlineData("config.GetSection(\"not a plain name\")[\"Url\"]")]
    [InlineData("config.GetConnectionString(parameter)")]
    public void A_path_with_a_part_that_is_not_a_plain_constant_gives_no_name(string expression) =>
        Assert.Null(SettingName(expression));
}
