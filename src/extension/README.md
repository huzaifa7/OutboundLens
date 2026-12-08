# OutboundLens

OutboundLens shows which external dependencies (HTTP APIs, databases, messaging, caches and storage) each deployable .NET application in a repository talks to, with source evidence for every claim. Analysis runs locally, and no repository data leaves your machine.

**Status: Feature 0 (foundation).** This build contains only the walking skeleton. **OutboundLens: Open** shows a panel that checks the local analyzer. No dependency discovery is implemented yet.

## Requirements

- VS Code 1.149 or later.
- The .NET 10 runtime or later. OutboundLens uses `dotnet` from `PATH`, or the user setting `outboundLens.dotnetPath`.

The extension is disabled in Restricted Mode and in virtual workspaces.
