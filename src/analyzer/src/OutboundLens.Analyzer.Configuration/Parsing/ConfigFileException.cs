namespace OutboundLens.Analyzer.Configuration.Parsing;

/// <summary>
/// A configuration file that cannot be analysed. Carries a diagnostic code and a position only: never file
/// content or a parser's message, which could quote it.
/// </summary>
internal sealed class ConfigFileException(string code, int? line = null, int? column = null) : Exception(code)
{
    public string Code { get; } = code;

    public int? Line { get; } = line;

    public int? Column { get; } = column;
}
