using OutboundLens.Analyzer.Configuration.Files;

namespace OutboundLens.Analyzer.UnitTests.Configuration;

/// <summary>Project files are read as XML and never evaluated (F2 research R4, F3 research R2).</summary>
public sealed class ProjectXmlTests : IDisposable
{
    private readonly TempTree _tree = new();

    public void Dispose() => _tree.Dispose();

    [Fact]
    public void A_well_formed_file_gives_its_root_element()
    {
        var path = _tree.Add("A.csproj", """<Project Sdk="Microsoft.NET.Sdk"/>""");

        Assert.Equal("Project", ProjectXml.Load(path)?.Name.LocalName);
    }

    [Theory]
    [InlineData("<Project>")]
    [InlineData("not xml")]
    [InlineData("""<!DOCTYPE Project [<!ENTITY a "b">]><Project>&a;</Project>""")]
    [InlineData("""<!DOCTYPE Project SYSTEM "file:///etc/passwd"><Project/>""")]
    public void A_malformed_file_or_one_with_a_dtd_gives_nothing(string content)
    {
        Assert.Null(ProjectXml.Load(_tree.Add("A.csproj", content)));
    }

    [Fact]
    public void A_file_over_5_megabytes_or_one_that_is_missing_gives_nothing()
    {
        var large = _tree.Add("A.csproj", "<Project>" + new string(' ', 5 * 1024 * 1024) + "</Project>");

        Assert.Null(ProjectXml.Load(large));
        Assert.Null(ProjectXml.Load(Path.Combine(_tree.Root, "missing.csproj")));
    }

    private static string Nested(int levels) =>
        string.Concat(Enumerable.Repeat("<a>", levels)) + string.Concat(Enumerable.Repeat("</a>", levels));

    [Fact]
    public void A_file_nested_more_than_64_levels_deep_gives_nothing()
    {
        Assert.NotNull(ProjectXml.Load(_tree.Add("A.csproj", Nested(64))));
        Assert.Null(ProjectXml.Load(_tree.Add("B.csproj", Nested(65))));
    }

    [Theory]
    [InlineData("", "A.cs", "A.cs")]
    [InlineData("src/App", "A.cs", "src/App/A.cs")]
    [InlineData("src/App", @"..\Lib\A.cs", "src/Lib/A.cs")]
    [InlineData("src/App", "./Sub/A.cs", "src/App/Sub/A.cs")]
    [InlineData("src/App", "../../A.cs", "A.cs")]
    public void A_literal_relative_path_resolves_from_its_folder(string folder, string include, string expected)
    {
        Assert.Equal(expected, ProjectXml.Resolve(folder, include));
    }

    [Theory]
    [InlineData("src", "")]
    [InlineData("src", "$(Root)/A.cs")]
    [InlineData("src", "@(Files)")]
    [InlineData("src", "*.cs")]
    [InlineData("src", "A?.cs")]
    [InlineData("src", "%(Identity)")]
    [InlineData("src", "C:/A.cs")]
    [InlineData("src", "/etc/A.cs")]
    [InlineData("src", "../../A.cs")]
    [InlineData("", "../A.cs")]
    public void Anything_but_a_literal_path_inside_the_root_is_rejected(string folder, string include)
    {
        Assert.Null(ProjectXml.Resolve(folder, include));
    }
}
