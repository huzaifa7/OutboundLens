# Privacy

Your repository stays on your machine. OutboundLens sends nothing anywhere and collects no usage data.

## What runs on your machine

Two things: the extension inside VS Code, and an analyzer that it starts with your installed `dotnet`. The analyzer reads the files of the folders you open and never builds, restores or runs your code. If Git is installed, the analyzer asks it which of those files are ignored ([configuration discovery](configuration-discovery.md#files-that-are-read)). Nothing is scanned until you run **OutboundLens: Scan Workspace** or choose to scan in the panel ([scanning and refreshing](analysis-lifecycle.md)).

## What is stored

Scan results are held in memory only and are gone when VS Code closes. The panel remembers its view, filters and search text while the window is open, also in memory only ([what is remembered](search-and-filters.md#what-is-remembered)). OutboundLens writes no file in your repository and keeps none elsewhere. Its one setting, `outboundLens.dotnetPath`, is stored by VS Code if you set it. The check that the panel's code cannot write to disk is [no-egress.test.ts](../tests/security/no-egress.test.ts).

## What is logged

The **OutboundLens** output channel records what happened: event names, request numbers, outcomes, counts, durations and the .NET version. It does not record file contents, file paths, addresses, settings or secrets, and every field passes through a redactor before it is written ([redactor.test.ts](../tests/extension-unit/redactor.test.ts), [no-secrets.test.ts](../tests/security/no-secrets.test.ts)). VS Code keeps output channels in its own log folder on your machine.

## What leaves your machine

Nothing. The product makes no network request, and no repository content or secret is transmitted. The extension and panel code is checked for network and telemetry use on every change ([no-egress.test.ts](../tests/security/no-egress.test.ts)), the analyzer references no networking library ([NetworkReferencesTests.cs](../tests/analyzer-unit/OutboundLens.Analyzer.UnitTests/Documentation/NetworkReferencesTests.cs)), the installed package is watched for connections before each release, and the panel's content security policy blocks every network address ([security and accessibility](security-and-accessibility.md)).

Two things are outside OutboundLens: VS Code itself and the .NET runtime have their own network and telemetry settings, and if you follow a link from these pages your browser makes that request.

Secrets are masked inside the analyzer before anything is displayed. Masking works from the shape of the text and can miss some: see [what masking can miss](configuration-discovery.md#what-masking-can-miss) before you share a screenshot.
