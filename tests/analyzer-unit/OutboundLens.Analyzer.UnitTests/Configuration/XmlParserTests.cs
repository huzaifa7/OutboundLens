using System.Text;
using OutboundLens.Analyzer.Configuration.Parsing;
using OutboundLens.Analyzer.Configuration.Recognition;

namespace OutboundLens.Analyzer.UnitTests.Configuration;

public sealed class XmlParserTests
{
    private static IReadOnlyList<ConfigEntry>? ParseOrNull(string xml, bool isNamed = true) =>
        XmlConfigurationParser.Parse(Encoding.UTF8.GetBytes(xml), isNamed);

    private static List<ConfigEntry> Parse(string xml, bool isNamed = true) => [.. ParseOrNull(xml, isNamed)!];

    private static string Describe(ConfigEntry entry) => $"{string.Join(entry.KeySeparator, entry.KeySegments)}={entry.Value}";

    /// <summary>The entries the recogniser would report, as key paths.</summary>
    private static IEnumerable<string> Reported(string xml) =>
        Parse(xml).Where(e => ValueRecognizer.Recognize(e).Count > 0).Select(e => string.Join('/', e.KeySegments));

    [Fact]
    public void Connection_strings_are_keyed_by_name()
    {
        var entries = Parse("""
            <configuration><connectionStrings>
              <add name="OrdersDb" connectionString="Server=db.invalid" providerName="System.Data.SqlClient" />
            </connectionStrings></configuration>
            """);

        Assert.Equal(["connectionStrings/OrdersDb=Server=db.invalid"], entries.Select(Describe));
    }

    [Fact]
    public void Application_settings_are_keyed_by_key()
    {
        var entries = Parse("""<configuration><appSettings><add key="PaymentsUrl" value="https://pay.invalid" /></appSettings></configuration>""");

        Assert.Equal(["appSettings/PaymentsUrl=https://pay.invalid"], entries.Select(Describe));
    }

    [Fact]
    public void Service_client_endpoints_are_keyed_by_name_and_attribute()
    {
        const string xml = """
            <configuration><system.serviceModel><client>
              <endpoint name="Billing" address="http://billing.invalid/Service.svc" binding="basicHttpBinding" contract="Billing.IService" />
              <endpoint address="http://unnamed.invalid/Service.svc" />
            </client></system.serviceModel></configuration>
            """;

        Assert.Equal(
            ["system.serviceModel/client/Billing/address", "system.serviceModel/client/endpoint/address"],
            Reported(xml));
    }

    [Fact]
    public void Application_settings_classes_are_keyed_by_setting_name()
    {
        var entries = Parse("""
            <configuration><applicationSettings><My.Settings>
              <setting name="ServiceUrl" serializeAs="String"><value>https://svc.invalid</value></setting>
            </My.Settings></applicationSettings></configuration>
            """);

        Assert.Contains("applicationSettings/My.Settings/ServiceUrl=https://svc.invalid", entries.Select(Describe));
    }

    [Fact]
    public void Element_text_is_read_and_trimmed()
    {
        var entries = Parse("<configuration><Gateway><Url>\n  https://gw.invalid\n</Url><Other><![CDATA[x]]></Other></Gateway></configuration>");

        Assert.Equal(["Gateway/Url=https://gw.invalid", "Gateway/Other=x"], entries.Select(Describe));
    }

    [Fact]
    public void Lines_and_columns_point_at_the_value()
    {
        var entries = Parse("<configuration>\n  <appSettings>\n    <add key=\"A\" value=\"x\" />\n  </appSettings>\n  <B>y</B>\n</configuration>");

        Assert.Equal([(3, 25), (5, 6)], entries.Select(e => (e.Line, e.Column)));
    }

    [Fact]
    public void Another_root_element_is_part_of_the_key_path()
    {
        var entries = Parse("""<services><service name="PaymentsUrl" value="https://pay.invalid" /></services>""", isNamed: false);

        Assert.Equal(["services/PaymentsUrl=https://pay.invalid"], entries.Select(Describe));
    }

    [Theory]
    [InlineData("<configuration><appSettings/></configuration>")]
    [InlineData("<configuration><connectionStrings/></configuration>")]
    [InlineData("<configuration><location><appSettings/></location></configuration>")]
    [InlineData("<configuration><system.serviceModel><client/></system.serviceModel></configuration>")]
    [InlineData("<anything><item key=\"ApiEndpoint\" value=\"x\"/></anything>")]
    [InlineData("<anything><item name=\"Broker\" value=\"x\"/></anything>")]
    public void An_unnamed_file_with_a_recognised_structure_is_analysed(string xml)
    {
        Assert.NotNull(ParseOrNull(xml, isNamed: false));
    }

    [Theory]
    [InlineData("<configuration><packageSources><add key=\"nuget.org\" value=\"https://api.invalid\"/></packageSources></configuration>")]
    [InlineData("<project><appSettings/></project>")]
    [InlineData("<configuration><client/></configuration>")]
    [InlineData("<anything><item key=\"Title\" value=\"https://a.invalid\"/></anything>")]
    [InlineData("<anything><item key=\"ApiEndpoint\"/></anything>")]
    [InlineData("<anything><item>")]
    [InlineData("not xml at all")]
    [InlineData("<!DOCTYPE a><a/>")]
    [InlineData("")]
    public void An_unnamed_file_without_one_is_ignored_silently(string xml)
    {
        Assert.Null(ParseOrNull(xml, isNamed: false));
    }

    [Fact]
    public void A_malformed_named_file_gives_a_position()
    {
        var error = Assert.Throws<ConfigFileException>(() => Parse("<configuration>\n  <appSettings>\n</configuration>"));

        Assert.Equal("scan.file_malformed", error.Code);
        Assert.Equal(3, error.Line);
        Assert.NotNull(error.Column);
    }

    [Fact]
    public void A_malformed_unnamed_file_is_reported_once_it_is_known_to_be_configuration()
    {
        var error = Assert.Throws<ConfigFileException>(() => Parse("<configuration><appSettings></configuration>", isNamed: false));

        Assert.Equal("scan.file_malformed", error.Code);
    }

    [Theory]
    [InlineData("<!DOCTYPE configuration><configuration/>")]
    [InlineData("<?xml version=\"1.0\"?><!DOCTYPE c [<!ENTITY e SYSTEM \"file:///C:/Windows/win.ini\">]><configuration><a>&e;</a></configuration>")]
    [InlineData("<!DOCTYPE c [<!ENTITY a \"aaaaaaaaaa\"><!ENTITY b \"&a;&a;&a;&a;\">]><configuration><a>&b;</a></configuration>")]
    [InlineData("<!DOCTYPE c SYSTEM \"http://attacker.invalid/x.dtd\"><configuration/>")]
    public void A_document_type_declaration_is_rejected(string xml)
    {
        var error = Assert.Throws<ConfigFileException>(() => Parse(xml));

        Assert.Equal("scan.xml_dtd_rejected", error.Code);
        Assert.DoesNotContain("invalid", error.Message, StringComparison.Ordinal);
    }

    [Theory]
    [InlineData(64, null)]
    [InlineData(65, "scan.file_too_deep")]
    public void Nesting_is_limited_to_64_elements(int depth, string? code)
    {
        var xml = "<configuration>" + string.Concat(Enumerable.Repeat("<a>", depth - 1)) + string.Concat(Enumerable.Repeat("</a>", depth - 1)) + "</configuration>";

        var error = Record.Exception(() => Parse(xml));

        Assert.Equal(code, (error as ConfigFileException)?.Code);
    }

    [Theory]
    [InlineData("<!-- <auto-generated> -->\n<configuration><appSettings/></configuration>")]
    [InlineData("<?xml version=\"1.0\"?>\n<!--\n <auto-generated>\n  by a tool\n </auto-generated>\n-->\n<configuration/>")]
    public void A_generated_file_is_ignored(string xml)
    {
        Assert.Null(ParseOrNull(xml));
    }

    [Fact]
    public void Namespaces_schemas_and_assembly_metadata_are_not_reported()
    {
        const string xml = """
            <configuration xmlns="http://schemas.invalid/config" xmlns:xsi="http://www.w3.invalid/2001/XMLSchema-instance"
                           xsi:noNamespaceSchemaLocation="http://schemas.invalid/a.xsd">
              <configSections><section name="s" type="T" helpUrl="http://help.invalid" /></configSections>
              <runtime><assemblyBinding xmlns="urn:schemas-microsoft-com:asm.v1"><codeBase href="http://code.invalid/a.dll" /></assemblyBinding></runtime>
              <appSettings><add key="ApiUrl" value="https://api.invalid" /></appSettings>
            </configuration>
            """;

        Assert.Equal(["appSettings/ApiUrl"], Reported(xml));
    }

    [Fact]
    public void A_connection_strings_section_stored_elsewhere_names_no_server()
    {
        const string xml = """<configuration><connectionStrings configSource="db.config"><remove name="Local.Sql" /></connectionStrings></configuration>""";

        Assert.Empty(Reported(xml));
    }

    [Fact]
    public void A_transform_that_removes_a_setting_yields_nothing()
    {
        const string xml = """
            <configuration xmlns:xdt="http://schemas.microsoft.com/XML-Document-Transform">
              <appSettings>
                <add key="OldUrl" value="https://old.invalid" xdt:Transform="Remove" xdt:Locator="Match(key)" />
                <add key="NewUrl" value="https://new.invalid" xdt:Transform="Replace" xdt:Locator="Match(key)" />
              </appSettings>
              <connectionStrings xdt:Transform="RemoveAll"><add name="Db" connectionString="Server=db.invalid" /></connectionStrings>
            </configuration>
            """;

        Assert.Equal(["appSettings/NewUrl"], Reported(xml));
    }

    [Fact]
    public void A_declared_encoding_with_a_byte_order_mark_is_honoured()
    {
        var encoding = Encoding.Unicode;
        byte[] bytes = [.. encoding.GetPreamble(), .. encoding.GetBytes("<?xml version=\"1.0\" encoding=\"utf-16\"?><configuration><A>é</A></configuration>")];

        Assert.Equal("é", Assert.Single(XmlConfigurationParser.Parse(bytes, isNamed: true)!).Value);
    }

    [Fact]
    public void An_empty_named_file_has_no_entries()
    {
        Assert.Empty(Parse("  \n"));
    }
}
