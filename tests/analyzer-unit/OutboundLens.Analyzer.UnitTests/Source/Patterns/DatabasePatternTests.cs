namespace OutboundLens.Analyzer.UnitTests.Source.Patterns;

/// <summary>One detecting and one non-detecting case per database pattern (source-discovery-rules.md section 3).</summary>
public sealed class DatabasePatternTests
{
    private const string Sql = "\"Server=db.invalid;Database=Orders\"";

    [Theory]
    [InlineData("Microsoft.Data.SqlClient", $"new SqlConnection({Sql})", "db.sqlServer", "new SqlConnection")]
    [InlineData("Npgsql", "new NpgsqlConnection(\"Host=db.invalid;Database=orders\")", "db.postgres", "new NpgsqlConnection")]
    [InlineData("Npgsql", "NpgsqlDataSource.Create(\"Host=db.invalid;Database=orders\")", "db.postgres", "NpgsqlDataSource.Create")]
    [InlineData("MySqlConnector", $"new MySqlConnection({Sql})", "db.mysql", "new MySqlConnection")]
    [InlineData("MySql.Data.MySqlClient", $"new MySqlConnection({Sql})", "db.mysql", "new MySqlConnection")]
    [InlineData("Oracle.ManagedDataAccess.Client", "new OracleConnection(\"Data Source=db.invalid:1521/orders\")", "db.oracle", "new OracleConnection")]
    [InlineData("MongoDB.Driver", "new MongoClient(\"mongodb://db.invalid:27017/orders\")", "db.mongo", "new MongoClient")]
    [InlineData("Microsoft.Azure.Cosmos", "new CosmosClient(\"https://acct.documents.invalid:443/\", key)", "db.cosmos", "new CosmosClient")]
    [InlineData("Microsoft.EntityFrameworkCore", $"options.UseSqlServer({Sql})", "db.efCore", "UseSqlServer")]
    [InlineData("Microsoft.EntityFrameworkCore", "options.UseNpgsql(\"Host=db.invalid;Database=orders\")", "db.efCore", "UseNpgsql")]
    [InlineData("Microsoft.EntityFrameworkCore", $"options.UseMySql({Sql}, version)", "db.efCore", "UseMySql")]
    [InlineData("Microsoft.EntityFrameworkCore", $"options.UseMySQL({Sql})", "db.efCore", "UseMySQL")]
    [InlineData("Microsoft.EntityFrameworkCore", "options.UseOracle(\"Data Source=db.invalid:1521/orders\")", "db.efCore", "UseOracle")]
    [InlineData("Microsoft.EntityFrameworkCore", "options.UseCosmos(\"https://acct.documents.invalid:443/\", key, name)", "db.efCore", "UseCosmos")]
    public void Detects(string import, string expression, string patternId, string api) =>
        PatternAssert.Detects($"using {import}; var x = {expression};", patternId, "database", api);

    [Theory]
    [InlineData("Microsoft.Data.SqlClient", "new SqlConnection()")]
    [InlineData("Npgsql", "new NpgsqlConnection()")]
    [InlineData("Npgsql", "NpgsqlDataSource.Open(\"Host=db.invalid\")")]
    [InlineData("MySqlConnector", "new MySqlConnection()")]
    [InlineData("Oracle.ManagedDataAccess.Client", "new OracleConnection()")]
    [InlineData("MongoDB.Driver", "new MongoClient()")]
    [InlineData("Microsoft.Azure.Cosmos", "new CosmosClientOptions(\"https://acct.documents.invalid\")")]
    [InlineData("Microsoft.EntityFrameworkCore", "options.UseSqlServer()")]
    [InlineData("Microsoft.EntityFrameworkCore", "options.UseSqlite(\"Data Source=orders.db\")")]
    [InlineData("Microsoft.EntityFrameworkCore", "options.UseSqlServer(\"Data Source=orders.mdf\")")]
    [InlineData("Microsoft.Data.SqlClient", "new SqlConnection(\"\")")]
    public void Reports_nothing(string import, string expression) =>
        PatternAssert.ReportsNothing($"using {import}; var x = {expression};");

    [Fact]
    public void A_non_literal_connection_string_is_reported_as_unresolved()
    {
        var finding = Assert.Single(SourceHarness.Find(
            "using Microsoft.Data.SqlClient; class A { object M(IConfiguration c) => new SqlConnection(c.GetConnectionString(\"Orders\")); }"));

        Assert.Equal("unresolved", finding.Status);
        Assert.Equal("ConnectionStrings:Orders", finding.Reference?.Name);
    }

    [Fact]
    public void A_repository_extension_method_with_a_catalogued_name_is_not_reported() =>
        PatternAssert.ReportsNothing($$"""
            using Microsoft.EntityFrameworkCore;
            static class Extensions
            {
                public static void UseSqlServer(this object o, string s) { }
                static void M(object options) => options.UseSqlServer({{Sql}});
            }
            """);
}
