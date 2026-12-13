using System.Reflection;

namespace OutboundLens.Analyzer.UnitTests.Documentation;

/// <summary>
/// The analyzer's own assemblies cannot open a connection: none references a networking library
/// (Feature 10, research R7). The privacy page says so.
/// </summary>
public sealed class NetworkReferencesTests
{
    private static readonly string[] _networking =
        ["System.Net.Http", "System.Net.Sockets", "System.Net.WebClient", "System.Net.Requests"];

    [Theory]
    [InlineData("OutboundLens.Analyzer")]
    [InlineData("OutboundLens.Analyzer.Core")]
    [InlineData("OutboundLens.Analyzer.Configuration")]
    [InlineData("OutboundLens.Analyzer.Source")]
    [InlineData("OutboundLens.Analyzer.Attribution")]
    public void No_networking_library_is_referenced(string assembly)
    {
        var found = Assembly.Load(assembly).GetReferencedAssemblies()
            .Select(reference => reference.Name!)
            .Intersect(_networking)
            .ToList();

        Assert.True(found.Count == 0, $"{assembly} references {string.Join(", ", found)}");
    }
}
