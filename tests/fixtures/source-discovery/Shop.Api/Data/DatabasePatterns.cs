using Microsoft.Azure.Cosmos;
using Microsoft.Data.SqlClient;
using MongoDB.Driver;
using MySqlConnector;
using Npgsql;
using Oracle.ManagedDataAccess.Client;

namespace Shop.Api.Data;

public sealed class Repositories(IConfiguration configuration)
{
    public void Open()
    {
        const string billing = "Server=billing.invalid;Database=Billing;Integrated Security=true";
        var sql = new SqlConnection(billing);
        var postgres = new NpgsqlConnection("Host=pg.invalid;Database=stock");
        var source = NpgsqlDataSource.Create(configuration["Stock:ConnectionString"]!);
        var mysql = new MySqlConnection("Server=mysql.invalid;Database=legacy");
        var oracle = new OracleConnection("Data Source=oracle.invalid:1521/finance");
        var mongo = new MongoClient("mongodb://mongo.invalid:27017/sessions");
        var cosmos = new CosmosClient("https://shop.documents.invalid:443/", configuration["Cosmos:Key"]);
    }
}
