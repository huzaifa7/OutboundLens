# Contract: Classification and Grouping Rules

The testable detail behind the spec. User documentation (`docs/dependency-classification.md`) is written from this. Every rule needs a test where it applies and one where it does not. Everything is computed from masked output.

## 1. A finding's own category

The first row that applies. "General web client" means a pattern whose category is `http-api`.

| # | Finding | Category |
|---|---|---|
| 1 | Source finding from a database, cache, messaging or storage pattern, including unresolved and masked | The pattern's category |
| 2 | `broker_address` | `messaging` |
| 3 | `storage_endpoint` | `storage` |
| 4 | `service_uri`: `mongodb`, `mongodb+srv`, `postgres`, `postgresql`, `mysql`, `sqlserver` | `database` |
| 5 | `service_uri`: `redis`, `rediss` | `cache` |
| 6 | `service_uri`: `amqp`, `amqps`, `kafka`, `mqtt`, `mqtts`, `nats` | `messaging` |
| 7 | Cache connection string (`host[:port],name=***…`) | `cache` |
| 8 | Connection string with `AccountEndpoint` | `database` |
| 9 | Connection string with `AccountName` or `BlobEndpoint` | `storage` |
| 10 | Connection string whose `Endpoint` starts `sb://` | `messaging` |
| 11 | Connection string with `Database`, `Initial Catalog`, `Data Source` or `Server` | `database` |
| 12 | Any value whose host is in the cloud host list (§2) | The list's category |
| 13 | Source finding from a general web client, including unresolved and masked | `http-api` |
| 14 | `web_address` with status `confirmed` (configuration: endpoint key), or from `literal.named` | `http-api` |
| 15 | Anything else, including a `web_address` with status `inferred` from configuration, and unresolved or masked configuration values | `other` |

## 2. Cloud hosts and products

Suffixes match whole labels, ignoring case.

| Host | Category | Product |
|---|---|---|
| `*.database.windows.net` | database | Azure SQL Database (refines SQL Server) |
| `*.postgres.database.azure.com` | database | Azure Database for PostgreSQL (refines PostgreSQL) |
| `*.mysql.database.azure.com` | database | Azure Database for MySQL (refines MySQL) |
| `*.documents.azure.com` | database | Azure Cosmos DB |
| `*.mongodb.net` | database | MongoDB Atlas (refines MongoDB) |
| `*.rds.amazonaws.com` | database | — |
| `*.redis.cache.windows.net` | cache | Azure Cache for Redis (refines Redis) |
| `*.cache.amazonaws.com` | cache | — |
| `*.servicebus.windows.net` | messaging | — (Service Bus and Event Hubs share it) |
| `sqs.*.amazonaws.com` | messaging | Amazon SQS |
| `*.blob.core.windows.net` | storage | Azure Blob Storage |
| `*.queue.core.windows.net` | storage | Azure Queue Storage |
| `*.table.core.windows.net` | storage | Azure Table Storage |
| `*.file.core.windows.net` | storage | Azure Files |
| `s3.amazonaws.com`, `*.s3.amazonaws.com`, `s3.*.amazonaws.com`, `*.s3.*.amazonaws.com` | storage | Amazon S3 |

Products from code:

| Pattern or API | Product |
|---|---|
| `db.sqlServer`, `UseSqlServer` | SQL Server |
| `db.postgres`, `UseNpgsql` | PostgreSQL |
| `db.mysql`, `UseMySql`, `UseMySQL` | MySQL |
| `db.oracle`, `UseOracle` | Oracle Database |
| `db.mongo` | MongoDB |
| `db.cosmos`, `UseCosmos` | Azure Cosmos DB |
| `msg.rabbit` | RabbitMQ |
| `msg.serviceBus` | Azure Service Bus |
| `msg.eventHubs` | Azure Event Hubs |
| `msg.kafka` | Apache Kafka |
| `msg.sqs` | Amazon SQS |
| `cache.redis`, `cache.redisRegistration` | Redis |
| `storage.azureBlob` / `azureQueue` / `azureTable` | Azure Blob / Queue / Table Storage |
| `storage.s3` | Amazon S3 |

Products from a scheme: `postgres`/`postgresql` PostgreSQL, `mysql` MySQL, `sqlserver` SQL Server, `mongodb`/`mongodb+srv` MongoDB, `redis`/`rediss` Redis, `kafka` Apache Kafka, `s3` Amazon S3.

A dependency's product is the one all its evidence that names a product agrees on. A refining product and the engine it refines agree, and the refining one is shown. Otherwise there is none.

## 3. Normalised destination

| Part | From an address | From a connection string |
|---|---|---|
| protocol | The scheme, lower case; empty for `postgres`, `postgresql`, `mysql`, `sqlserver`, `mongodb`, `redis`, `amqp`, `kafka`, `sb` and for a bare `host:port` | The scheme of the server field if it has one, treated as for an address; otherwise empty |
| host | Authority without user information, lower case; several hosts stay in the order written | First of `Server`, `Data Source`, `Addr`, `Address`, `Network Address`, `Host`, `Endpoint`, `AccountEndpoint`, `BlobEndpoint`, `AccountName`, lower case, without a `tcp:` prefix. An instance name (`host\name`) is kept |
| port | Removed if it is the default for the written scheme | From `server,port`, `server:port` or `Port`; removed if default (below) |
| resource | Path without leading or trailing slash, case kept | `Database`, `Initial Catalog` or `EntityPath`, case kept |

- Default ports by scheme: `http` 80, `https` 443, `ws` 80, `wss` 443, `ftp` 21, `sftp` 22, `smtp` 25, `ldap` 389, `ldaps` 636, `amqp` 5672, `amqps` 5671, `kafka` 9092, `mqtt` 1883, `mqtts` 8883, `nats` 4222, `redis` 6379, `mongodb` 27017, `postgres` and `postgresql` 5432, `mysql` 3306, `sqlserver` 1433.
- Default ports where no scheme is written: 1433, 3306, 5432, 5672, 6379, 9092, 27017.
- Query and fragment are dropped. Masked parts (`***`) and variable parts (`<***>`) are compared as written.
- A cache connection string is its first entry; options are dropped.
- A network share is protocol `unc`, server as host, the rest as resource.
- A value masked whole, or a connection string with no server field, has **no destination** and is grouped by place (§4).

## 4. Grouping

A dependency's identity:

| Finding | Identity |
|---|---|
| Confirmed or inferred, with a destination | category + destination |
| Unresolved, all references named | category + scope + the set of (reference type, name) |
| No destination, or an unnamed reference, from configuration | status + category + folder + file + masked key path |
| No destination, or an unnamed reference, from source | status + category + folder + file + containing type + containing member + pattern id |

- The last two rows are the finding's *place*. Unresolved ones also include the scope. A missing containing type or member is an empty part.
- Scope is the application; with none, the owning project; with none, the file.
- A finding with several references counts as named only if all of them are.
- Reference types are compared as written: `environment_variable` and `configuration_key` with the same name are different.
- For unresolved findings, rule §1 and FR-004 apply across the findings of one scope that name the same references, so an unclassified setting and a code use of the same environment variable are one dependency.
- Where there is a destination or a named reference, origin (configuration or source), written form, status (confirmed or inferred), file and environment are not part of identity.
- A dependency is `confirmed` if any of its evidence not matched by setting name is confirmed, `unresolved` if its identity is unresolved, and otherwise `inferred`.

## 5. Matching by setting name

Applies to an unresolved source finding whose reference is a named configuration key, once for each application that has the finding. A name is always the whole key path (§9).

1. Candidates are the configuration findings that the same application has, whose setting name equals the key, ignoring case. JSON: the key path. XML: `appSettings/K` is `K`; `connectionStrings/N` is `ConnectionStrings:N`. Unresolved declarations are candidates too.
2. A candidate with a specific category of its own is kept only if it equals the reference's.
3. An unclassified candidate is kept only if every specific category of its destination (or, if unresolved, its references), together with the categories of all references matching it by name in any application, is the reference's category.
4. The reference becomes evidence, marked *matched by setting name*, on each kept candidate's dependency. Its category counts for FR-004; its status does not count.
5. With no candidate kept, it is grouped as an ordinary unresolved finding (§4).

A finding with no application is never matched.

## 6. Identifiers

32 lower-case hex digits: SHA-256, first 16 bytes, of the parts joined by NUL.

| Identity | Parts |
|---|---|
| Resolved | `dependency`, category, protocol, host, port, resource |
| Unresolved | `unresolved`, category, scope, references sorted |
| By place, configuration | `place`, status, category, scope, folder, file, masked key path |
| By place, source | `place`, status, category, scope, folder, file, containing type, containing member, pattern id |

Scope is empty unless the status is unresolved. No part is a line, a column, a count, an absolute path or unmasked text.

## 7. Order

Dependencies are sent in the order of their first finding, configuration findings before source findings, as now. A matched reference never decides a dependency's position or label.

## 8. Limit

Each matched dependency of a reference is one link toward the 100,000 of Feature 3 FR-010a. A finding still gets all its links or none.

## 9. Setting names in code

The name of a configuration reference is its whole key path, or absent.

| Code | Name |
|---|---|
| `config["A:B"]`, `config.GetValue<string>("A:B")` | `A:B` |
| `config.GetConnectionString("N")` | `ConnectionStrings:N` |
| `ConfigurationManager.AppSettings["K"]` | `K` |
| `config.GetSection("A")["B"]`, `config.GetSection("A").GetSection("B")["C"]`, `GetRequiredSection` likewise | `A:B`, `A:B:C` |
| `config.GetSection("A").Value` | `A` |
| `section["B"]`, where `section` is a local or `readonly` field assigned once from `config.GetSection("A")` | `A:B` |
| `section["B"]`, where `section` is a parameter declared `IConfigurationSection`, or is assigned a section any other way | none |
| Any section or key name that is not a constant | none |

A parameter or member declared `IConfiguration` and never assigned a section is the root. The Feature 1 rules for showing reference names apply to the whole path.
