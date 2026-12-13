# What OutboundLens supports

OutboundLens is an early release. This page says what it reads, what it leaves out, what it reports and where it stops. Each section links to the page with the full rules.

## Repositories and project kinds

A supported repository is one or more folders of .NET code: C# projects (`.csproj`) with their source and configuration files, opened in VS Code 1.149 or later. The .NET 10 runtime or later must be installed. Projects do not need to be built or restored.

These kinds of project are told apart, from what the project file declares:

- a web application or API
- an Azure Functions app
- a worker service
- a desktop application
- a console application
- a library, shown only through the applications that use it
- a developer or build tool
- a project needing review, when its settings do not show what it is
- a test project, which is left out

Not supported: F# and Visual Basic code, other languages, virtual workspaces, and folders opened in Restricted Mode. The full rules are in [applications and their dependencies](application-attribution.md).

## Configuration formats

- `appsettings.json` and `appsettings.*.json`
- `web.config`, `app.config` and their transforms
- other `*.config` and `*.xml` files, when they hold application settings, connection strings or service endpoints

Other formats, such as YAML, `.env` files, environment variables set outside the repository and secret stores, are not read. The full rules are in [configuration discovery](configuration-discovery.md).

## What is excluded

Build output, package and third-party folders, tool folders, test projects, test folders and files, generated files and folder links are left out. An excluded file produces no result and no message, so **if something you expect is missing, check first whether it is in one of those places**: a folder named `packages` or `artifacts`, a project that references a test framework, or a file whose name ends `.g.cs`. The exact lists are under [files that are skipped](configuration-discovery.md#files-that-are-skipped) and [which code is read](source-discovery.md#which-code-is-read).

A file that was read but could not be parsed is not silent: it is listed under **Problems**.

## What is detected

In C# code, the clients of HTTP APIs, databases, message brokers, caches and storage, and addresses given to a name that says it is one. In configuration, web addresses, connection strings, service addresses, hosts, brokers and storage. The recognised types and members are listed in [source discovery](source-discovery.md), and the kinds of value in [configuration discovery](configuration-discovery.md#what-is-recognised).

## Categories

Each dependency has exactly one category. How it is decided, and which products are named, is in [dependency classification](dependency-classification.md).

| Category             | For example                             |
| -------------------- | --------------------------------------- |
| HTTP/API             | A web service an application calls      |
| Database             | SQL Server, PostgreSQL, Cosmos DB       |
| Messaging            | RabbitMQ, Azure Service Bus, Kafka      |
| Cache                | Redis                                   |
| Storage              | Azure Blob Storage, Amazon S3           |
| Other / Unclassified | Anything the evidence does not identify |

## Limits

**The analysis is static.** It reads files and never runs your code or connects to anything, so a result shows what the repository says, not what happens when it runs.

**Uncertainty is shown, not hidden.** A value that is only known when the application runs is shown as **unresolved**. A destination that is ambiguous, because it comes from several projects, a shared folder or a project needing review, is not given to an application by guesswork: it is listed with the reason. A dependency in libraries that no application references is shown under **Shared**.

A scan stops at 10,000 results, at files over 5 MB, after 30 seconds without progress or after 10 minutes, and says so. Each detailed page ends with its own known limitations.

### Sizes that have been measured

All figures are from one machine (an Intel Core i7-13620H with 16 GB, Windows 11), so treat them as an indication.

| Size                                 | What was measured                                                     | Record                                                                                     |
| ------------------------------------ | --------------------------------------------------------------------- | ------------------------------------------------------------------------------------------ |
| About 1,350 files in 50 projects     | A scan took about 4 s, and up to about 25 s from a cold disk          | [scan and cancel](../specs/009-analysis-lifecycle-resilience/evidence/performance.md)      |
| 200 nodes and 300 lines in the graph | Drawn in under 0.2 s                                                  | [the graph](../specs/006-dependency-graph/evidence/performance.md)                         |
| 500 evidence items on a dependency   | Shown in under 0.3 s                                                  | [the inspector](../specs/007-dependency-inspector/evidence/performance.md)                 |
| 1,000 dependencies                   | A filter or a typed character drawn in under 0.2 s                    | [search and filters](../specs/008-search-filters-usability/evidence/performance.md)        |
| 5,000 dependencies                   | Drawn in about 2 s; actions took up to about 1.5 s; no limit promised | [small to very large repositories](../specs/010-webview-hardening/evidence/performance.md) |
