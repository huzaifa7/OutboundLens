namespace OutboundLens.Analyzer.Configuration.Recognition;

/// <summary>An address without a scheme: <c>[user@]host[:port][tail]</c>. The tail needs a port before it.</summary>
internal readonly record struct HostEntryText(bool HasUserInfo, HostText Host, bool HasTail)
{
    public static bool TryParse(string text, out HostEntryText entry)
    {
        entry = default;
        var at = text.LastIndexOf('@');
        if (at >= 0 && text.AsSpan(0, at).ContainsAny(" \t\r\n"))
        {
            return false;
        }

        var rest = text[(at + 1)..];
        var cut = rest.AsSpan().IndexOfAny("/;?#");
        if (!HostText.TryParse(cut < 0 ? rest : rest[..cut], out var host) || (cut >= 0 && host.Port is null))
        {
            return false;
        }

        entry = new HostEntryText(at >= 0, host, cut >= 0);
        return true;
    }
}
