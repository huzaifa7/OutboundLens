namespace Shop.Api.Legacy;

// The repository's own type: using it is not evidence of a database.
public sealed class SqlConnection(string name)
{
    public string Name { get; } = name;
}

public static class LegacyUse
{
    public static SqlConnection Open() => new SqlConnection("Server=not-a-database.invalid;Database=x");
}
