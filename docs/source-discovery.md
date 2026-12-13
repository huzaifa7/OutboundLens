# Source discovery

**OutboundLens: Scan Workspace** reads the production C# code in your open folders, as well as its [configuration](configuration-discovery.md), and lists the places that refer to an external system: an HTTP API, a database, a message broker, a cache or storage. It runs on your machine, contacts nothing it finds, and saves nothing.

A result is a reference found in source code. It does not show that the code runs.

## Reading the results

Results are shown [under the application they belong to](application-attribution.md). Code and settings that point at the same destination are [one dependency](dependency-classification.md), shown once for each application with every place. Open an entry and select a place to go to that line. If the address is written somewhere else, such as in a constant, **Declared at** takes you there.

| Status     | Meaning                                                                                      |
| ---------- | -------------------------------------------------------------------------------------------- |
| Confirmed  | The address is written in the code and passed to a client the code clearly identifies        |
| Inferred   | The address is written in the code, but what uses it is not certain                          |
| Unresolved | A client is clearly set up, but its address comes from configuration or somewhere at runtime |

An unresolved reference names the configuration key or environment variable when the code names one, including every section it is read through. If the same application's settings files declare that key, the reference is listed with the declaration and marked [Matched by setting name](dependency-classification.md#matched-by-setting-name). OutboundLens never reads an environment variable's value.

An address counts as written in the code when it is a literal where it is used, a constant, a `readonly` field set only where it is declared, or a local variable assigned once. A literal host with variable parts shows them as `<***>`. Values are not followed through methods, parameters or properties.

## What is recognised

| Category  | Recognised                                                                                                                                                                                        |
| --------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| HTTP API  | `HttpClient` base address and requests, `HttpRequestMessage`, `WebRequest.Create`, RestSharp, Refit, gRPC channels, `ClientWebSocket`                                                             |
| Database  | SQL Server, PostgreSQL, MySQL, Oracle, MongoDB and Cosmos DB clients, and the Entity Framework Core `Use…` methods                                                                                |
| Messaging | RabbitMQ, Azure Service Bus, Azure Event Hubs, Kafka, Amazon SQS                                                                                                                                  |
| Cache     | StackExchange.Redis and `AddStackExchangeRedisCache`                                                                                                                                              |
| Storage   | Azure Blob, Queue and Table storage, Amazon S3                                                                                                                                                    |
| Any       | An address given to a constant, field, property or variable whose name says it is one, such as `OrdersApiUrl` or `BillingEndpoint`. These are **Inferred**, and categorised by the address itself |

Your packages do not need to be restored: types are matched by name and by the namespaces your code and project files import.

### Types and members

The exact names that are looked for. A name matches only when your code or project files name the library's namespace. `BaseAddress` is also read on the client that `AddHttpClient` configures.

| Type                                                                                                                               | What is read                                                                                                                                                                                                                                                                 |
| ---------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `HttpClient`                                                                                                                       | `BaseAddress`, `GetAsync`, `GetStringAsync`, `GetByteArrayAsync`, `GetStreamAsync`, `PostAsync`, `PutAsync`, `PatchAsync`, `DeleteAsync`, `GetFromJsonAsync`, `GetFromJsonAsAsyncEnumerable`, `DeleteFromJsonAsync`, `PostAsJsonAsync`, `PutAsJsonAsync`, `PatchAsJsonAsync` |
| `HttpRequestMessage`, `RestClient`, `RestClientOptions`                                                                            | constructor                                                                                                                                                                                                                                                                  |
| `WebRequest`, `NpgsqlDataSource`                                                                                                   | `Create`                                                                                                                                                                                                                                                                     |
| `RestService`                                                                                                                      | `For`                                                                                                                                                                                                                                                                        |
| `GrpcChannel`                                                                                                                      | `ForAddress`                                                                                                                                                                                                                                                                 |
| `ClientWebSocket`                                                                                                                  | `ConnectAsync`                                                                                                                                                                                                                                                               |
| `SqlConnection`, `NpgsqlConnection`, `MySqlConnection`, `OracleConnection`, `MongoClient`, `CosmosClient`                          | constructor                                                                                                                                                                                                                                                                  |
| Any options builder, as an extension method                                                                                        | `UseSqlServer`, `UseNpgsql`, `UseMySql`, `UseMySQL`, `UseOracle`, `UseCosmos`                                                                                                                                                                                                |
| `ConnectionFactory`                                                                                                                | `HostName`, `Uri`                                                                                                                                                                                                                                                            |
| `ServiceBusClient`, `EventHubProducerClient`, `EventHubConsumerClient`                                                             | constructor                                                                                                                                                                                                                                                                  |
| `ProducerConfig`, `ConsumerConfig`, `AdminClientConfig`, `ClientConfig`                                                            | `BootstrapServers`                                                                                                                                                                                                                                                           |
| `AmazonSQSConfig`, `AmazonS3Config`                                                                                                | `ServiceURL`                                                                                                                                                                                                                                                                 |
| `ConnectionMultiplexer`                                                                                                            | `Connect`, `ConnectAsync`                                                                                                                                                                                                                                                    |
| `AddStackExchangeRedisCache`                                                                                                       | `Configuration`                                                                                                                                                                                                                                                              |
| `BlobServiceClient`, `BlobContainerClient`, `BlobClient`, `QueueServiceClient`, `QueueClient`, `TableServiceClient`, `TableClient` | constructor                                                                                                                                                                                                                                                                  |

A request call is listed only if it states a full address or a host. `client.GetAsync(url)` alone is not listed; the place where the client's base address is set is.

## What is not reported

- Comments and documentation comments, and text that matches nothing above, such as log or exception messages.
- Relative addresses, local file paths and local database files.
- Addresses the program listens on, such as those given to `UseUrls`.
- Attribute arguments, such as XML namespaces.

## Which code is read

All `*.cs` files, except:

| Left out        | Rule                                                                                                            |
| --------------- | --------------------------------------------------------------------------------------------------------------- |
| Folders         | `bin`, `obj`, `publish`, `artifacts`, `TestResults`, `node_modules`, `packages`, `vendor` and tool folders      |
| Test projects   | The same rule as for [configuration](configuration-discovery.md#files-that-are-skipped)                         |
| Test folders    | Named `test` or `tests`, or ending `.Test`, `.Tests`, `.UnitTests` or `.IntegrationTests`                       |
| Test files      | Files that declare tests with xUnit, NUnit or MSTest                                                            |
| Generated files | Names ending `.g.cs`, `.g.i.cs`, `.generated.cs` or `.designer.cs`, and files that start with `<auto-generated` |
| Generated code  | Types and members marked `[GeneratedCode]`                                                                      |

A file in a test project or folder is read if a production project names it in `<Compile Include>`. A file name alone never excludes a file: `ConnectionTest.cs` is read if it declares no tests.

## Masking

Addresses are masked inside the analyzer, by the same rules as [configuration values](configuration-discovery.md#masking), including [what masking can miss](configuration-discovery.md#what-masking-can-miss). No code is shown: only the destination, the file, line, class and method, and the name of the API.

## Limits

| Limit                                                      | What happens                                       |
| ---------------------------------------------------------- | -------------------------------------------------- |
| File over 5 MB                                             | Skipped, listed under **Problems**                 |
| Code nested more than about 400 levels                     | Skipped, listed under **Problems**                 |
| File with syntax errors                                    | Read as far as possible, listed under **Problems** |
| 10,000 results, counting configuration and source together | The scan stops and says so                         |
| 30 seconds without progress, or 10 minutes in total        | The scan stops; results so far are kept            |

## Known limitations

- A wrapper or factory of your own around a client is not recognised. An address given to it is found only if it has a name such as `…Url` or `…Endpoint`.
- Values are not followed through methods, parameters, or fields assigned while the program runs.
- Code inside `#if` blocks for a symbol is skipped, since no symbols are defined. The `#else` branch is read.
- Project files are read, not evaluated: conditions and property expansion are ignored, and so are wildcards when deciding which code to read.
- Destinations that differ only in a masked part, such as two webhook tokens on one host, are shown as one dependency.
- A test helper that is outside test projects and test folders, and declares no tests, is read as production code.
- Code written specifically to exhaust the C# parser, for example by hiding brackets from the nesting check, can make a scan fail.

The exact rules are in [source-discovery-rules.md](../specs/003-source-code-discovery/contracts/source-discovery-rules.md).
