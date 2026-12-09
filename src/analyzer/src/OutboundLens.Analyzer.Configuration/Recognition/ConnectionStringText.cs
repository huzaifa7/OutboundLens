namespace OutboundLens.Analyzer.Configuration.Recognition;

/// <summary>One <c>;</c>-separated part of a connection string.</summary>
/// <param name="Name">The trimmed text before <c>=</c>; the whole part if there is no <c>=</c>.</param>
/// <param name="Value">The trimmed value without its quotes, or null if there is no <c>=</c>.</param>
/// <param name="IsClosed">False if a quote or brace was opened and never closed.</param>
internal sealed record ConnectionStringPart(string Name, string? Value, bool IsClosed);

/// <summary>Splits connection strings, treating <c>;</c> inside quotes or braces as ordinary text.</summary>
internal static class ConnectionStringText
{
    private static readonly HashSet<string> _serverNames = new(StringComparer.OrdinalIgnoreCase)
    {
        "Server", "Data Source", "Addr", "Address", "Network Address", "Host", "AccountEndpoint", "AccountName",
        "Endpoint", "BlobEndpoint",
    };

    /// <summary>The name says where the connection goes (discovery rules section 4).</summary>
    public static bool IsServerName(string name) => _serverNames.Contains(name);

    public static List<ConnectionStringPart> Split(string text)
    {
        var parts = new List<ConnectionStringPart>();
        var position = 0;
        while (position < text.Length)
        {
            var separator = text.AsSpan(position).IndexOfAny(';', '=');
            if (separator < 0 || text[position + separator] == ';')
            {
                var end = separator < 0 ? text.Length : position + separator;
                var bare = text[position..end].Trim();
                if (bare.Length > 0)
                {
                    parts.Add(new ConnectionStringPart(bare, null, true));
                }

                position = end + 1;
                continue;
            }

            var name = text.Substring(position, separator).Trim();
            position += separator + 1;
            parts.Add(ReadValue(text, name, ref position));
        }

        return parts;
    }

    /// <summary>Reads from <paramref name="position"/> to just past the <c>;</c> that ends the value.</summary>
    private static ConnectionStringPart ReadValue(string text, string name, ref int position)
    {
        while (position < text.Length && text[position] == ' ')
        {
            position++;
        }

        if (position < text.Length && text[position] is '"' or '\'' or '{')
        {
            var close = text[position] == '{' ? '}' : text[position];
            var value = new System.Text.StringBuilder();
            for (var i = position + 1; i < text.Length; i++)
            {
                if (text[i] != close)
                {
                    value.Append(text[i]);
                }
                else if (i + 1 < text.Length && text[i + 1] == close)
                {
                    value.Append(close);
                    i++;
                }
                else
                {
                    var next = text.IndexOf(';', i + 1);
                    var trailing = text[(i + 1)..(next < 0 ? text.Length : next)];
                    position = next < 0 ? text.Length : next + 1;
                    return new ConnectionStringPart(name, value.ToString(), string.IsNullOrWhiteSpace(trailing));
                }
            }

            position = text.Length;
            return new ConnectionStringPart(name, value.ToString(), false);
        }

        var semicolon = text.IndexOf(';', position);
        var stop = semicolon < 0 ? text.Length : semicolon;
        var plain = text[position..stop].Trim();
        position = stop + 1;
        return new ConnectionStringPart(name, plain, true);
    }
}
