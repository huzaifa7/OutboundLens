# OutboundLens

See which external systems (HTTP APIs, databases, messaging, caches and storage) each deployable .NET application in your repository talks to, with the file and line that shows it. OutboundLens reads your code and configuration on your machine; nothing leaves it.

**Version 0.1.0, an early release** (marked Preview): expect gaps, and please [report them](https://github.com/huzaifa7/OutboundLens/issues).

![The graph in the Dark Modern theme: three applications (Shop.Api, Shop.Functions, Shop.Worker) joined by lines to nine dependencies, each marked with its category; nothing is selected.](../../docs/media/graph-dark.png)

![The same graph with the Orders database selected: its lines from Shop.Api and Shop.Worker stand out, and the inspector on the right shows the masked connection string and two pieces of evidence.](../../docs/media/inspector-dark.png)

![The list view in the Dark Modern theme: the three applications with their dependency counts, one unattributed address with the reason, and one project that needs review.](../../docs/media/list-dark.png)

## Quick start

Try it on the invented sample repository, `samples/shop-demo`, which needs no restore or build.

1. Download the [OutboundLens repository](https://github.com/huzaifa7/OutboundLens) and open its `samples/shop-demo` folder in VS Code. Trust the folder when asked.
2. From the Command Palette, run **OutboundLens: Open**.
3. Run **OutboundLens: Scan Workspace**. A graph of three applications and their dependencies appears.
4. Select a dependency, such as the Orders database. The inspector opens with its evidence.
5. Select an evidence line to open that file and line.

Then run **OutboundLens: Scan Workspace** on your own repository.

## Requirements

- Windows and Linux. macOS is not verified: it may work, fail to start or look different.
- VS Code 1.149 or later.
- The .NET 10 runtime or later. OutboundLens uses `dotnet` from `PATH`, or the user setting `outboundLens.dotnetPath`.

It cannot run in Restricted Mode, in virtual workspaces or in VS Code for the Web, because it starts a local process to read your files.

## Privacy

Analysis runs locally. There is no network request and no usage data, and results are never saved. Secrets are masked before anything is shown, but masking works from the shape of the text, so check before you share a screenshot. See [privacy](../../docs/privacy.md).

## Limits

The analysis is static: it shows what your repository says, not what happens when it runs, and a line in the graph does not show that an application calls a dependency. C# and .NET configuration files are read; other languages are not. See [what is supported](../../docs/supported.md).

## Feedback

Open an issue in the [issue tracker](https://github.com/huzaifa7/OutboundLens/issues), after reading [how to report a problem](../../docs/reporting-problems.md). Report security problems privately, as the [security policy](../../SECURITY.md) describes.
