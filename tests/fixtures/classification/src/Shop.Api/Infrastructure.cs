using System;
using System.Net.Http;
using Azure.Messaging.ServiceBus;
using Azure.Storage.Blobs;
using Microsoft.EntityFrameworkCore;

namespace Shop.Api;

public class Infrastructure
{
    public void Messages()
    {
        var bus = new ServiceBusClient("Endpoint=sb://shop-bus.servicebus.windows.net/;SharedAccessKeyName=app;SharedAccessKey=OUTBOUNDLENS_CANARY_BUS_KEY");
    }

    public void Files()
    {
        // The address in appsettings.json: one dependency.
        var uploads = new BlobServiceClient(new Uri("https://shopfiles.blob.core.windows.net/uploads#OUTBOUNDLENS_CANARY_FRAGMENT"));
    }

    public void Export(HttpClient client)
    {
        // A general web client calling a storage host: it is storage, not an API.
        client.GetAsync("https://shopexports.blob.core.windows.net/exports");
    }

    public void Ledger(DbContextOptionsBuilder options)
    {
        // The ledger database of appsettings.json, and which database it is.
        options.UseNpgsql("Host=ledger-db.invalid;Database=ledger");
    }
}
