# OutboundLens

OutboundLens shows which external dependencies (HTTP APIs, databases, messaging, caches and storage) each deployable .NET application in a repository talks to, with source evidence for every claim. Analysis runs locally, and no repository data leaves your machine.

## Scan your workspace

Run **OutboundLens: Scan Workspace**. A panel lists the external destinations named in your .NET configuration files and production C# code:

- **Dependencies**: web addresses, connection strings, service addresses, hosts, message brokers and storage named in configuration, each with its file, line and key.
- **Unresolved**: configuration values that point at an environment variable, placeholder or key vault, which OutboundLens never resolves.
- **Source references**: places in your code that refer to an HTTP API, database, message broker, cache or storage. Select one to open that line. Test and generated code is left out. A reference does not show that the code runs. See [what is recognised and what is not](https://github.com/huzaifa7/OutboundLens/blob/main/docs/source-discovery.md).
- **Problems**: files that could not be analysed.

Secrets are masked before anything is shown, and results are never saved. Masking works from the shape of the text, so a short secret in a URL path or name can slip through: check before sharing a screenshot.

**OutboundLens: Open** opens the panel without scanning.

## Requirements

- VS Code 1.149 or later.
- The .NET 10 runtime or later. OutboundLens uses `dotnet` from `PATH`, or the user setting `outboundLens.dotnetPath`.

The extension is disabled in Restricted Mode and in virtual workspaces.
