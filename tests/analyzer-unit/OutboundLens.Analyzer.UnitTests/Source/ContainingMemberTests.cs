namespace OutboundLens.Analyzer.UnitTests.Source;

/// <summary>The class and method are given only where the code has them (User Story 1, scenarios 2 and 3).</summary>
public sealed class ContainingMemberTests
{
    private const string Use = "new SqlConnection(\"Server=db.invalid;Database=Orders\")";

    [Theory]
    [InlineData($"class Orders {{ void Save() {{ var c = {Use}; }} }}", "Orders", "Save")]
    [InlineData($"class Orders {{ Orders() {{ var c = {Use}; }} }}", "Orders", "Orders")]
    [InlineData($"class Orders {{ object Connection => {Use}; }}", "Orders", "Connection")]
    [InlineData($"class Orders {{ object Connection {{ get {{ return {Use}; }} }} }}", "Orders", "Connection")]
    [InlineData($"class Orders {{ void Save() {{ object Open() => {Use}; }} }}", "Orders", "Open")]
    [InlineData($"class Orders {{ void Save() {{ Run(() => {Use}); }} }}", "Orders", "Save")]
    [InlineData($"class Outer {{ record Inner {{ void Save() {{ var c = {Use}; }} }} }}", "Outer.Inner", "Save")]
    [InlineData($"namespace N; struct Orders<T> {{ void Save() {{ var c = {Use}; }} }}", "Orders", "Save")]
    [InlineData($"class Orders {{ object _c = {Use}; }}", "Orders", null)]
    [InlineData($"class Orders {{ object Connection {{ get; }} = {Use}; }}", "Orders", null)]
    [InlineData($"var c = {Use};", null, null)]
    [InlineData($"void Open() {{ var c = {Use}; }}", null, "Open")]
    public void Names_what_surrounds_the_use(string code, string? type, string? member)
    {
        var finding = Assert.Single(SourceHarness.Find("using Microsoft.Data.SqlClient; " + code));

        Assert.Equal(type, finding.ContainingType);
        Assert.Equal(member, finding.ContainingMember);
    }
}
