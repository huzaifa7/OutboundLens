using System.Text.Json;
using System.Text.RegularExpressions;
using OutboundLens.Analyzer.Attribution.Dependencies;
using OutboundLens.Analyzer.Core.Protocol;
using OutboundLens.Analyzer.UnitTests.Configuration;
using OutboundLens.Analyzer.UnitTests.Source;

namespace OutboundLens.Analyzer.UnitTests.Attribution;

/// <summary>
/// Classification rules sections 4, 6 and 7 and spec FR-004: which findings are evidence of one dependency,
/// what category and status it has, and what identifies it.
/// </summary>
public sealed class DependencyGrouperTests : IDisposable
{
    private readonly AttributionHarness _repo = new();

    public DependencyGrouperTests() => _repo.Web("One").Web("Two").Library("Lib").Library("Other");

    public void Dispose() => _repo.Dispose();

    private string The(string findingId) => Assert.Single(_repo.DependenciesOf(findingId));

    private ExternalDependency Of(string findingId) => _repo.Dependency(The(findingId));

    private static SourceReference Variable(string? name) => new() { Type = "environment_variable", Name = name };

    private string Unresolved(string file, params string?[] names) => _repo.Setting(
        file, "***", "unknown", "unresolved", [.. names.Select(n => new ConfigurationReference { Type = "environment_variable", Name = n })]);

    private void AssertOne(params string[] findings) => Assert.Single(findings.Select(The).Distinct());

    private void AssertApart(params string[] findings) => Assert.Equal(findings.Length, findings.Select(The).Distinct().Count());

    [Fact]
    public void Configuration_and_code_naming_one_destination_are_one_dependency()
    {
        var setting = _repo.Setting("One/appsettings.json", "HTTPS://A.invalid:443/");
        var code = _repo.Source("One/A.cs", "https://a.invalid");

        _repo.Run();

        AssertOne(setting, code);
        Assert.Single(_repo.Dependencies);
    }

    [Fact]
    public void The_form_and_kind_of_a_value_are_not_part_of_its_identity()
    {
        var connection = _repo.Setting("One/appsettings.json", "Host=db.invalid;Database=shop;Password=***", "connection_string");
        var address = _repo.Setting("Two/appsettings.json", "postgres://db.invalid:5432/shop", "service_uri");

        _repo.Run();

        AssertOne(connection, address);
    }

    [Fact]
    public void Different_resources_on_one_host_stay_apart()
    {
        var orders = _repo.Setting("One/appsettings.json", "https://a.invalid/orders");
        var billing = _repo.Setting("One/b.json", "https://a.invalid/billing");
        var bare = _repo.Source("One/A.cs", "https://a.invalid");

        _repo.Run();

        AssertApart(orders, billing, bare);
    }

    [Fact]
    public void Confirmed_and_inferred_evidence_is_one_confirmed_dependency()
    {
        var inferred = _repo.Setting("One/appsettings.json", status: "inferred");
        var confirmed = _repo.Source("One/A.cs");

        _repo.Run();

        AssertOne(inferred, confirmed);
        Assert.Equal("confirmed", Of(inferred).Status);
    }

    [Fact]
    public void A_dependency_with_only_inferred_evidence_is_inferred()
    {
        var one = _repo.Setting("One/appsettings.json", status: "inferred");
        var two = _repo.Setting("Two/appsettings.json", status: "inferred");

        _repo.Run();

        AssertOne(one, two);
        Assert.Equal("inferred", Of(one).Status);
    }

    [Fact]
    public void An_unresolved_reference_is_never_one_with_a_resolved_one()
    {
        var resolved = _repo.Source("One/A.cs", "https://a.invalid/");
        var unresolved = _repo.Source("One/B.cs", unresolved: "A_URL");

        _repo.Run();

        AssertApart(resolved, unresolved);
        Assert.Equal("unresolved", Of(unresolved).Status);
    }

    [Fact]
    public void A_specific_category_wins_over_unclassified_wherever_in_the_workspace_it_comes_from()
    {
        var setting = _repo.Setting("One/appsettings.json");
        var code = _repo.Source("Two/A.cs");

        _repo.Run();

        AssertOne(setting, code);
        Assert.Equal("http-api", Of(setting).Category);
    }

    [Fact]
    public void Evidence_with_no_category_is_unclassified()
    {
        // A web address under a key that does not name an endpoint.
        var setting = _repo.Setting("One/appsettings.json", status: "inferred");

        _repo.Run();

        Assert.Equal("other", Of(setting).Category);
    }

    [Fact]
    public void Two_categories_for_one_destination_stay_apart_and_unclassified_evidence_is_a_third()
    {
        var database = _repo.Code("One/A.cs", "db.invalid:1", category: "database");
        var cache = _repo.Code("One/B.cs", "db.invalid:1", category: "cache");
        var neither = _repo.Setting("One/appsettings.json", "db.invalid:1", "host_port");

        _repo.Run();

        AssertApart(database, cache, neither);
        Assert.Equal(["other", "database", "cache"], _repo.Dependencies.Select(d => d.Category));
    }

    [Fact]
    public void A_named_unresolved_reference_is_one_dependency_per_application_across_configuration_and_code()
    {
        var setting = Unresolved("One/appsettings.json", "API_URL");
        var code = _repo.Source("One/A.cs", unresolved: "API_URL");
        var more = _repo.Source("One/B.cs", unresolved: "API_URL");
        var elsewhere = _repo.Source("Two/A.cs", unresolved: "API_URL");

        _repo.Run();

        AssertOne(setting, code, more);
        AssertApart(setting, elsewhere);
        Assert.Equal("http-api", Of(setting).Category);
        Assert.Equal("unresolved", Of(setting).Status);
    }

    [Fact]
    public void A_category_for_a_name_in_one_application_does_not_classify_it_in_another()
    {
        var setting = Unresolved("One/appsettings.json", "API_URL");
        _repo.Source("Two/A.cs", unresolved: "API_URL");

        _repo.Run();

        Assert.Equal("other", Of(setting).Category);
    }

    [Fact]
    public void An_environment_variable_and_a_configuration_key_of_one_name_are_different()
    {
        var variable = _repo.Source("One/A.cs", unresolved: "API_URL");
        var key = _repo.Reads("One/B.cs", "API_URL");

        _repo.Run();

        AssertApart(variable, key);
    }

    [Fact]
    public void Unassigned_names_are_grouped_within_a_project_or_else_a_file()
    {
        var first = _repo.Source("Lib/A.cs", unresolved: "API_URL");
        var second = _repo.Source("Lib/B.cs", unresolved: "API_URL");
        var elsewhere = _repo.Source("Other/A.cs", unresolved: "API_URL");
        var loose = _repo.Source("loose/A.cs", unresolved: "API_URL");
        var looseToo = _repo.Source("loose/B.cs", unresolved: "API_URL");

        _repo.Run();

        AssertOne(first, second);
        AssertApart(first, elsewhere, loose, looseToo);
    }

    [Fact]
    public void Several_references_are_grouped_only_with_the_same_set()
    {
        var both = Unresolved("One/appsettings.json", "HOST", "PORT");
        var reordered = Unresolved("One/b.json", "PORT", "HOST");
        var one = Unresolved("One/c.json", "HOST");

        _repo.Run();

        AssertOne(both, reordered);
        AssertApart(both, one);
    }

    [Fact]
    public void Unnamed_references_in_one_method_are_one_dependency()
    {
        var first = _repo.Code("One/A.cs", null, Variable(null));
        var second = _repo.Code("One/A.cs", null, Variable(null));
        var otherMethod = _repo.Code("One/A.cs", null, Variable(null), member: "Other");
        var otherClass = _repo.Code("One/A.cs", null, Variable(null), type: "Another");
        var otherPattern = _repo.Code("One/A.cs", null, Variable(null), pattern: "http.webRequest");
        var otherFile = _repo.Code("One/B.cs", null, Variable(null));

        _repo.Run();

        AssertOne(first, second);
        AssertApart(first, otherMethod, otherClass, otherPattern, otherFile);
    }

    [Fact]
    public void A_use_outside_any_class_or_method_has_a_place_too()
    {
        var first = _repo.Code("One/Program.cs", null, Variable(null), type: null, member: null);
        var second = _repo.Code("One/Program.cs", null, Variable(null), type: null, member: null);

        _repo.Run();

        AssertOne(first, second);
    }

    [Fact]
    public void A_setting_with_any_reference_unnamed_is_grouped_by_its_place()
    {
        var first = Unresolved("One/appsettings.json", "HOST", null);
        var samePlace = Unresolved("One/appsettings.json", "PORT", null);
        var otherFile = Unresolved("One/b.json", "HOST", null);

        _repo.Run();

        AssertOne(first, samePlace);
        AssertApart(first, otherFile);
    }

    [Fact]
    public void Values_that_cannot_be_read_are_grouped_by_file_and_key()
    {
        var first = _repo.Setting("One/appsettings.json", "***", key: "***");
        var sameShownKey = _repo.Setting("One/appsettings.json", "***", key: "***");
        var otherKey = _repo.Setting("One/appsettings.json", "***", key: "A:C");
        var otherFile = _repo.Setting("One/b.json", "***", key: "***");
        var otherStatus = _repo.Setting("One/appsettings.json", "***", status: "inferred", key: "***");

        _repo.Run();

        AssertOne(first, sameShownKey);
        AssertApart(first, otherKey, otherFile, otherStatus);
    }

    [Fact]
    public void An_unreadable_value_with_a_status_is_one_dependency_for_every_application_that_has_it()
    {
        _repo.File("Shared/Keys.cs").Web("Three", AttributionHarness.Include("../Shared/Keys.cs")).Web("Four", AttributionHarness.Include("../Shared/Keys.cs"));
        var shared = _repo.Code("Shared/Keys.cs", "***");

        _repo.Run();

        Assert.Equal(2, _repo.Attributions.Count(a => a.FindingIds.Contains(shared)));
        Assert.Single(_repo.DependenciesOf(shared));
    }

    [Fact]
    public void Dependencies_are_sent_in_the_order_of_their_first_finding_configuration_first()
    {
        var code = _repo.Source("One/A.cs", "https://second.invalid/");
        var setting = _repo.Setting("One/appsettings.json", "https://first.invalid/");

        _repo.Run();

        Assert.Equal([The(setting), The(code)], _repo.Dependencies.Select(d => d.Id));
    }

    [Fact]
    public void Identifiers_are_32_hex_digits_unique_and_do_not_depend_on_lines_or_the_number_of_locations()
    {
        var first = _repo.Source("One/A.cs", "https://a.invalid/");
        var unnamed = _repo.Code("One/A.cs", null, Variable(null));
        _repo.Run();
        var before = new[] { The(first), The(unnamed) };

        using var moved = new AttributionHarness();
        moved.Web("One");
        moved.Source("One/Z.cs", "https://other.invalid/");
        var again = moved.Source("One/B.cs", "https://a.invalid/");
        var more = moved.Source("One/C.cs", "https://a.invalid/");
        var unnamedAgain = moved.Code("One/A.cs", null, Variable(null));
        moved.Run();

        Assert.All(before, id => Assert.Matches(new Regex("^[0-9a-f]{32}$"), id));
        Assert.Equal(before[0], Assert.Single(moved.DependenciesOf(again)));
        Assert.Equal(before[0], Assert.Single(moved.DependenciesOf(more)));
        Assert.Equal(before[1], Assert.Single(moved.DependenciesOf(unnamedAgain)));
        Assert.Equal(moved.Dependencies.Count, moved.Dependencies.Select(d => d.Id).Distinct().Count());
    }

    private const string Canary = "OUTBOUNDLENS_CANARY_SECRET_9f3c";

    private static ExternalDependency Only(params Candidate[] candidates) =>
        Assert.Single(DependencyGrouper.Group([.. candidates.Select(c => new Use(c, "scope"))], []).Dependencies);

    /// <summary>Spec FR-018: what is hidden cannot tell two dependencies, or two identifiers, apart.</summary>
    [Theory]
    [InlineData("https://alice:first-secret@a.invalid/x", "https://bob:other-secret@a.invalid/x")]
    [InlineData("https://alice:first-secret@a.invalid/x", "https://a.invalid/x")]
    [InlineData("Server=db.invalid;Database=shop;User Id=a;Password=first-secret", "Server=db.invalid;Database=shop;User Id=b;Password=other-secret")]
    [InlineData("https://a.invalid/x?key=first-secret", "https://a.invalid/x?key=other-secret&page=2")]
    [InlineData("https://a.invalid/x?key=first-secret", "https://a.invalid/x")]
    [InlineData("https://a.invalid/x#first-secret", "https://a.invalid/x#other-secret")]
    [InlineData("https://a.invalid/keys/Zx8Qm2Lp9Rt4Vb7Nc1Jh6Wg3Es5Kd0Fa", "https://a.invalid/keys/Pq4Ws9Ed2Rf7Tg1Yh6Uj3Ik8Ol5Mn0Bv")]
    [InlineData("https://hooks.slack.com/services/T000/B000/first-secret", "https://hooks.slack.com/services/T111/B111/other-secret")]
    [InlineData("redis.invalid:6379,password=first-secret", "redis.invalid:6379,password=other-secret,ssl=True")]
    public void Values_that_differ_only_in_hidden_parts_are_one_dependency_with_one_identifier(string first, string second)
    {
        var one = Candidate.Of(Masked.One("Api:Url", first));
        var other = Candidate.Of(Masked.One("Api:Url", second));

        Assert.Equal(Only(one).Id, Only(other).Id);
        Assert.Equal(Only(one).Id, Only(one, other with { FindingId = "another" }).Id);
    }

    /// <summary>Everything an identifier can be made from.</summary>
    private static string IdentityParts(Candidate candidate) => JsonSerializer.Serialize(new
    {
        candidate.Category,
        candidate.Destination,
        References = candidate.References.Select(r => $"{r.Type} {r.Name}"),
        candidate.Place,
        candidate.Names,
    });

    [Theory]
    [InlineData(Canary + ":Url", "https://a.invalid/")]
    [InlineData("Keys:" + Canary + "@x:Url", "https://a.invalid/")]
    [InlineData("Api:Url", "${API_URL:-https://" + Canary + ".invalid}")]
    [InlineData("Api:Url", "<" + Canary + ">")]
    [InlineData("Api:Url", "https://user:" + Canary + "@a.invalid/")]
    public void A_secret_in_a_setting_is_in_no_part_of_an_identity(string key, string value)
    {
        var finding = Masked.One(key, value);

        Assert.DoesNotContain(Canary, IdentityParts(Candidate.Of(finding)), StringComparison.OrdinalIgnoreCase);
    }

    [Fact]
    public void A_secret_in_a_class_or_method_name_is_in_no_part_of_an_identity()
    {
        // No destination can be read, so the class and method are the identity.
        var findings = SourceHarness.Find($$"""
            using System;
            using System.Net.Http;
            class Client_{{Canary}}
            {
                void Call_{{Canary}}(HttpClient client, string address) => client.BaseAddress = new Uri(address);
            }
            """);

        var candidate = Candidate.Of(Assert.Single(findings));

        Assert.DoesNotContain(Canary, IdentityParts(candidate), StringComparison.OrdinalIgnoreCase);
    }
}
