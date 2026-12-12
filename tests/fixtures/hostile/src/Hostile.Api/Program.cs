// Fixture: strings from the hostile corpus, as source literals.
using System.Net.Http;

namespace Hostile.Api;

public static class Program
{
    public static void Main()
    {
        var http = new HttpClient
        {
            BaseAddress = new Uri("https://orders.invalid/<script>window.__outboundlensCorpusRan=true</script>"),
        };
        var second = new HttpClient
        {
            BaseAddress = new Uri("https://quote.invalid/\"><img src=x onerror=window.__outboundlensCorpusRan=true>"),
        };
        var third = new HttpClient { BaseAddress = new Uri("https://script-address.invalid/javascript:window.__outboundlensCorpusRan=true") };
        var key = "__proto__";
        var name = "webview/requestScan";
    }
}
