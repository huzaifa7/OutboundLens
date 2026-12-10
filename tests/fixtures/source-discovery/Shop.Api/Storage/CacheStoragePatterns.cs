using Amazon.S3;
using Azure.Data.Tables;
using Azure.Storage.Blobs;
using Azure.Storage.Queues;
using StackExchange.Redis;

namespace Shop.Api.Storage;

public static class Stores
{
    public static void Connect()
    {
        var redis = ConnectionMultiplexer.Connect("sessions.invalid:6380,ssl=true");
        var blobs = new BlobServiceClient(new Uri("https://shop.blob.core.windows.net"), null);
        var queue = new QueueClient(new Uri("https://shop.queue.core.windows.net/orders"), null);
        var table = new TableServiceClient(new Uri("https://shop.table.core.windows.net"), null);
        var s3 = new AmazonS3Config { ServiceURL = "https://s3.invalid" };
    }
}
