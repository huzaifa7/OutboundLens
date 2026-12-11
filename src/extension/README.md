# OutboundLens

OutboundLens shows which external dependencies (HTTP APIs, databases, messaging, caches and storage) each deployable .NET application in a repository talks to, with source evidence for every claim. Analysis runs locally, and no repository data leaves your machine.

## Scan your workspace

Run **OutboundLens: Scan Workspace**. OutboundLens reads your .NET configuration files and production C# code and lists the external destinations they name under the applications they belong to. A destination named in settings and used in code is one dependency, with a category (HTTP/API, Database, Messaging, Cache, Storage or Other) and every place it was found:

- **Applications**: your web apps and APIs, Azure Functions, worker services, desktop and console applications, each with its dependencies and where they were found. Select a place in code to open that line. A listed dependency does not show that the application calls it.
- **Shared** and **Unattributed**: dependencies that no application can be shown to have, with the reason.
- **Projects needing review**: projects whose settings do not show what they are.
- **Problems**: files that could not be analysed.

See [how dependencies are classified and grouped](https://github.com/huzaifa7/OutboundLens/blob/main/docs/dependency-classification.md), [how applications are identified](https://github.com/huzaifa7/OutboundLens/blob/main/docs/application-attribution.md) and [what is recognised in code](https://github.com/huzaifa7/OutboundLens/blob/main/docs/source-discovery.md).

Secrets are masked before anything is shown, and results are never saved. Masking works from the shape of the text, so a short secret in a URL path or name can slip through: check before sharing a screenshot.

**OutboundLens: Open** opens the panel without scanning.

## Requirements

- VS Code 1.149 or later.
- The .NET 10 runtime or later. OutboundLens uses `dotnet` from `PATH`, or the user setting `outboundLens.dotnetPath`.

The extension is disabled in Restricted Mode and in virtual workspaces.
