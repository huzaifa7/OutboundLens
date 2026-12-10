namespace OutboundLens.Analyzer.Source.Catalogue;

/// <summary>What code has to look like to match an entry.</summary>
internal enum PatternShape
{
    /// <summary><c>new Type(destination)</c>.</summary>
    Construction,

    /// <summary><c>Type.Member(destination)</c>.</summary>
    StaticCall,

    /// <summary><c>instance.Member(destination)</c>, where the instance is of the type.</summary>
    InstanceCall,

    /// <summary><c>anything.Member(destination)</c>, an extension method told apart by its name and namespace.</summary>
    ExtensionCall,

    /// <summary><c>instance.Member = destination</c>, including in an object initializer.</summary>
    Assignment,

    /// <summary><c>options.Member = destination</c>, where <c>options</c> is configured by a registration method.</summary>
    RegistrationAssignment,
}

/// <summary>One way code names an external system (contracts/source-discovery-rules.md section 3).</summary>
internal sealed record CatalogEntry
{
    public required string PatternId { get; init; }

    public required string Category { get; init; }

    public required PatternShape Shape { get; init; }

    /// <summary>The simple names of the types; empty for an extension method.</summary>
    public IReadOnlyList<string> Types { get; init; } = [];

    /// <summary>The namespaces any one of which the code must name for the type to be established.</summary>
    public required IReadOnlyList<string> Namespaces { get; init; }

    /// <summary>The methods or properties; empty for a construction.</summary>
    public IReadOnlyList<string> Members { get; init; } = [];

    /// <summary>The position of the destination argument. No other argument is read.</summary>
    public int Argument { get; init; }

    /// <summary>The key the destination is recognised under, as in a configuration file; the member name if null.</summary>
    public string? Key { get; init; }

    /// <summary>Whether a use whose destination the code does not state is reported as unresolved (FR-008).</summary>
    public bool ReportsNonLiteral { get; init; }

    /// <summary>The destination must be an absolute address, so anything without a scheme is relative.</summary>
    public bool RequiresAbsoluteAddress { get; init; }

    /// <summary>Whether a receiver of unstated type still matches, as inferred.</summary>
    public bool MatchesUnknownReceiver { get; init; }

    /// <summary>The registration method whose lambda parameter is the instance being configured.</summary>
    public string? RegistrationMethod { get; init; }

    /// <summary>Argument types that are not a destination: the overload takes an object built elsewhere.</summary>
    public IReadOnlyList<string> NonDestinationTypes { get; init; } = [];
}
