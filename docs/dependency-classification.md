# What each dependency is

A scan gathers every setting and every line of code that points at the same place into one **dependency**, and says what kind of thing it is. Which [application](application-attribution.md) has it is worked out first; nothing here changes that.

OutboundLens only reads your files. It does not connect to anything, look up host names or run your code, so a dependency shows what your repository says, not what happens when it runs.

## Categories

Every dependency has exactly one. The colour always appears beside the name and comes from your VS Code theme.

| Category             | Colour in most themes | Theme colour            |
| -------------------- | --------------------- | ----------------------- |
| HTTP/API             | Blue                  | `charts.blue`           |
| Database             | Purple                | `charts.purple`         |
| Messaging            | Orange                | `charts.orange`         |
| Cache                | Red                   | `charts.red`            |
| Storage              | Green                 | `charts.green`          |
| Other / Unclassified | Grey                  | `descriptionForeground` |

## How the category is decided

The first row that applies, for each piece of evidence:

| Evidence                                                                                         | Category             |
| ------------------------------------------------------------------------------------------------ | -------------------- |
| Code that uses a database, cache, messaging or storage client                                    | That client's        |
| A message broker address                                                                         | Messaging            |
| A storage endpoint or network share                                                              | Storage              |
| A `mongodb`, `mongodb+srv`, `postgres`, `postgresql`, `mysql` or `sqlserver` address             | Database             |
| A `redis` or `rediss` address                                                                    | Cache                |
| An `amqp`, `amqps`, `kafka`, `mqtt`, `mqtts` or `nats` address                                   | Messaging            |
| A cache connection string, such as `host:6379,password=…`                                        | Cache                |
| A connection string with `AccountEndpoint`                                                       | Database             |
| A connection string with `AccountName` or `BlobEndpoint`                                         | Storage              |
| A connection string whose `Endpoint` starts `sb://`                                              | Messaging            |
| A connection string with `Database`, `Initial Catalog`, `Data Source` or `Server`                | Database             |
| A [recognised cloud host](#recognised-cloud-hosts)                                               | The host's           |
| Code that uses a general web client, such as `HttpClient`                                        | HTTP/API             |
| A web address in a setting or named value whose name suggests an endpoint, such as `PaymentsUrl` | HTTP/API             |
| Anything else                                                                                    | Other / Unclassified |

So a web client calling Azure Blob Storage is **Storage**. A web address that no code calls and whose name does not suggest an endpoint, such as `TermsOfServiceLink`, is **Other / Unclassified**, as are mail, file-transfer and directory addresses. Apart from the endpoint-name row, the name of a setting never decides a category.

When the evidence for one destination disagrees:

- a specific category wins over Other / Unclassified;
- two specific categories (one place used as a cache and as a database) stay two dependencies, and any evidence that says neither is a third.

## Products

A product is shown only when a host name, a client library or an address scheme identifies it. If two pieces of evidence name different products, none is shown. A cloud version of a product agrees with it, and the cloud one is shown: Azure SQL Database and SQL Server give Azure SQL Database.

### Recognised cloud hosts

| Host                                                                                   | Category  | Product                        |
| -------------------------------------------------------------------------------------- | --------- | ------------------------------ |
| `*.database.windows.net`                                                               | Database  | Azure SQL Database             |
| `*.postgres.database.azure.com`                                                        | Database  | Azure Database for PostgreSQL  |
| `*.mysql.database.azure.com`                                                           | Database  | Azure Database for MySQL       |
| `*.documents.azure.com`                                                                | Database  | Azure Cosmos DB                |
| `*.mongodb.net`                                                                        | Database  | MongoDB Atlas                  |
| `*.rds.amazonaws.com`                                                                  | Database  | Not shown                      |
| `*.redis.cache.windows.net`                                                            | Cache     | Azure Cache for Redis          |
| `*.cache.amazonaws.com`                                                                | Cache     | Not shown                      |
| `*.servicebus.windows.net`                                                             | Messaging | Not shown: two services use it |
| `sqs.*.amazonaws.com`                                                                  | Messaging | Amazon SQS                     |
| `*.blob.core.windows.net`                                                              | Storage   | Azure Blob Storage             |
| `*.queue.core.windows.net`                                                             | Storage   | Azure Queue Storage            |
| `*.table.core.windows.net`                                                             | Storage   | Azure Table Storage            |
| `*.file.core.windows.net`                                                              | Storage   | Azure Files                    |
| `s3.amazonaws.com`, `*.s3.amazonaws.com`, `s3.*.amazonaws.com`, `*.s3.*.amazonaws.com` | Storage   | Amazon S3                      |

### Products named by code and schemes

| In your repository                                              | Product                            |
| --------------------------------------------------------------- | ---------------------------------- |
| `SqlConnection`, `UseSqlServer`, `sqlserver://`                 | SQL Server                         |
| `NpgsqlConnection`, `UseNpgsql`, `postgres://`, `postgresql://` | PostgreSQL                         |
| `MySqlConnection`, `UseMySql`, `mysql://`                       | MySQL                              |
| `OracleConnection`, `UseOracle`                                 | Oracle Database                    |
| `MongoClient`, `mongodb://`, `mongodb+srv://`                   | MongoDB                            |
| `CosmosClient`, `UseCosmos`                                     | Azure Cosmos DB                    |
| The RabbitMQ `ConnectionFactory`                                | RabbitMQ                           |
| `ServiceBusClient`                                              | Azure Service Bus                  |
| `EventHubProducerClient`, `EventHubConsumerClient`              | Azure Event Hubs                   |
| Kafka client settings, `kafka://`                               | Apache Kafka                       |
| `AmazonSQSConfig`                                               | Amazon SQS                         |
| StackExchange.Redis, the Redis cache registration, `redis://`   | Redis                              |
| The Azure Blob, Queue and Table clients                         | Azure Blob, Queue or Table Storage |
| `AmazonS3Config`, `s3://`                                       | Amazon S3                          |

## What counts as the same dependency

Same category and same destination: protocol, host, port and resource (path, database, queue, topic, share, bucket or container). These differences are ignored:

- capital letters in the protocol and host;
- a port that is the protocol's default or, where no protocol is written, 1433, 3306, 5432, 5672, 6379, 9092 or 27017;
- `postgres`, `postgresql`, `mysql`, `sqlserver`, `mongodb`, `redis`, `amqp`, `kafka` or `sb` at the front of an address, so that it matches a connection string;
- `tcp:` before a server name;
- the order of a connection string's fields, and every field other than the server, port and database or entity;
- a trailing slash, user names and passwords, query strings and fragments.

Everything else counts. Two paths on one host, two databases on one server, `http` and `https`, and a non-default port are each separate.

Configuration and code that name the same destination are one dependency. It is **Confirmed** if any of that evidence is confirmed, and each location keeps its own status.

### Values that are only known when the application runs

**Unresolved** evidence is grouped by the name it reads, within one application: two reads of `ORDERS_URL` in one application are one dependency, and the same name in another application is another. An environment variable and a configuration key are different even with the same name.

Where there is no name to go by (a value hidden completely, or code whose setting name is not a constant), evidence is grouped only if it is in the same place: the same file and setting, or the same file, class, method and kind of use.

### Matched by setting name

When code reads a setting by name, and the same application's settings files declare it, the code is listed with that declaration and marked **Matched by setting name**. The whole key must match, ignoring capital letters, including any sections: `GetSection("Payments")["Url"]` reads `Payments:Url`. If several files declare it, such as `appsettings.json` and `appsettings.Development.json`, the code is listed with each.

This shows that your repository declares a value for the setting. It does not show which value is used when the application runs: an environment variable or another source may override it.

A read is not matched when the setting's category contradicts what the code does with it, when the key cannot be read from the code, or when the file belongs to no application.

## Identifiers

Each dependency has an identifier that stays the same from one scan to the next, however the lines in your files move. It is made only from what the panel shows, never from a hidden value. It changes if the destination or category changes and, for a dependency grouped by place, if the file, class or method is renamed.

## Limitations

- Two different host names are two dependencies, even if they are the same system.
- A base address and a longer address under it are separate.
- Destinations that differ only in hidden parts cannot be told apart, so they are one dependency.
- Two database products on one server, with the same database name and standard ports, are one dependency with no product.
- A storage account name and its web address are not recognised as the same place.
- Values that cannot be told apart in one place are shown as one dependency even though they may differ.
- A configuration object passed into a method is taken to be the whole configuration, unless the code declares it as a section (`IConfigurationSection`).
- A cloud host that is not in the list above is treated like any other host.
- You cannot change a category or regroup dependencies.
- Results are kept only while VS Code is open.
