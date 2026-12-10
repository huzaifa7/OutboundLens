namespace OutboundLens.Analyzer.UnitTests.Source;

/// <summary>When the code says which type is meant (specs/003-source-code-discovery/research.md R3).</summary>
public sealed class TypeEstablishmentTests
{
    private const string Connection = "\"Server=db.invalid;Database=Orders\"";

    [Theory]
    [InlineData($"using Microsoft.Data.SqlClient; var c = new SqlConnection({Connection});")]
    [InlineData($"using System.Data.SqlClient; var c = new SqlConnection({Connection});")]
    [InlineData($"var c = new Microsoft.Data.SqlClient.SqlConnection({Connection});")]
    [InlineData($"var c = new global::Microsoft.Data.SqlClient.SqlConnection({Connection});")]
    [InlineData($"using Db = Microsoft.Data.SqlClient.SqlConnection; var c = new Db({Connection});")]
    [InlineData($"using Sql = Microsoft.Data.SqlClient; var c = new Sql.SqlConnection({Connection});")]
    [InlineData($"using Microsoft.Data.SqlClient; SqlConnection c = new({Connection});")]
    [InlineData($"using Microsoft.Data.SqlClient; class A {{ private readonly SqlConnection _c = new({Connection}); }}")]
    [InlineData($"namespace N {{ using Microsoft.Data.SqlClient; class A {{ object M() => new SqlConnection({Connection}); }} }}")]
    public void A_type_whose_namespace_the_code_names_is_confirmed(string code)
    {
        var finding = Assert.Single(SourceHarness.Find(code));

        Assert.Equal("db.sqlServer", finding.PatternId);
        Assert.Equal("confirmed", finding.Status);
    }

    [Fact]
    public void A_global_using_in_the_project_counts()
    {
        using var harness = new SourceHarness();
        harness
            .Add("App.csproj", """<Project Sdk="Microsoft.NET.Sdk" />""")
            .Add("Usings.cs", "global using Microsoft.Data.SqlClient;")
            .Add("Code.cs", $"var c = new SqlConnection({Connection});")
            .Scan();

        Assert.Equal("confirmed", Assert.Single(harness.Findings).Status);
    }

    [Fact]
    public void An_implicit_using_of_the_project_counts()
    {
        using var harness = new SourceHarness();
        harness
            .Add("App.csproj", """<Project Sdk="Microsoft.NET.Sdk"><PropertyGroup><ImplicitUsings>enable</ImplicitUsings></PropertyGroup></Project>""")
            .Add("Code.cs", """var c = new HttpClient { BaseAddress = new Uri("https://orders.invalid") };""")
            .Scan();

        Assert.Equal("confirmed", Assert.Single(harness.Findings).Status);
    }

    [Fact]
    public void A_type_whose_namespace_is_not_named_is_inferred_when_the_destination_is_literal()
    {
        var finding = Assert.Single(SourceHarness.Find($"var c = new SqlConnection({Connection});"));

        Assert.Equal("inferred", finding.Status);
        Assert.Equal("connection_string", finding.LiteralType);
    }

    [Fact]
    public void A_type_whose_namespace_is_not_named_is_not_reported_without_a_literal() =>
        Assert.Empty(SourceHarness.Find("class A { object M(string cs) => new SqlConnection(cs); }"));

    [Theory]
    [InlineData("using Acme.Data; class A { object M(string cs) => new SqlConnection(cs); }")]
    [InlineData($"namespace Acme.Data {{ class A {{ object M() => new SqlConnection({Connection}); }} }}")]
    [InlineData($"using Microsoft.Data.SqlClient; using Acme.Data; var c = new SqlConnection({Connection});")]
    public void A_repository_type_with_the_same_name_is_not_reported(string code)
    {
        using var harness = new SourceHarness();
        harness
            .Add("SqlConnection.cs", "namespace Acme.Data; public class SqlConnection { public SqlConnection(string s) { } }")
            .Add("Code.cs", code)
            .Scan();

        Assert.Empty(harness.Findings);
    }

    [Fact]
    public void A_name_qualified_with_another_namespace_is_not_reported() =>
        Assert.Empty(SourceHarness.Find($"var c = new Acme.Data.SqlConnection({Connection});"));

    [Fact]
    public void A_repository_type_from_a_referenced_project_is_not_reported()
    {
        using var harness = new SourceHarness();
        harness
            .Add("Lib/Lib.csproj", """<Project Sdk="Microsoft.NET.Sdk" />""")
            .Add("Lib/SqlConnection.cs", "public class SqlConnection { public SqlConnection(string s) { } }")
            .Add("App/App.csproj", """<Project Sdk="Microsoft.NET.Sdk"><ItemGroup><ProjectReference Include="../Lib/Lib.csproj" /></ItemGroup></Project>""")
            .Add("App/Code.cs", $"var c = new SqlConnection({Connection});")
            .Scan();

        Assert.Empty(harness.Findings);
    }
}
