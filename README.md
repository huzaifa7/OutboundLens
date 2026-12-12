# OutboundLens

OutboundLens is a Visual Studio Code extension that shows which external dependencies (HTTP APIs, databases, messaging, caches, storage) each deployable .NET application in a repository talks to, with source evidence for every claim. Analysis runs locally; no repository data leaves the machine.

**Status:** Feature 5, the dependency graph. **OutboundLens: Scan Workspace** finds the external destinations named in .NET configuration and production C# code, with secrets masked, and shows them as a graph of applications and their dependencies, with the same results as a list.

## Quick start

You need Git, Node.js 24 LTS with npm 11, the .NET 10 SDK and VS Code. On Linux you also need Xvfb. See [docs/development.md](docs/development.md#prerequisites) for the minimum versions.

```sh
npm run setup   # check prerequisites, install locked dependencies
npm run build   # contracts, analyzer, Webview, extension
npm run check   # format, lint, type check, contract freshness
npm test        # every test harness (Linux: xvfb-run -a npm test)
npm run package && npm run package:verify   # build and check the VSIX
```

Press **F5** (**Run OutboundLens**) in VS Code, then run **OutboundLens: Scan Workspace** in the window that opens.

## Documentation

- [The dependency graph](docs/dependency-graph.md): how to read it, what a line means, the controls and the limitations
- [The dependency inspector](docs/dependency-inspector.md): all the evidence for a dependency, who has it, and opening it in the editor
- [Scanning, refreshing and out-of-date results](docs/analysis-lifecycle.md): when a scan happens, how to refresh and cancel, and what the panel says about the age of the results
- [Search and filters](docs/search-and-filters.md): narrowing the graph and the list by name, address, file and category, and what is remembered
- [Configuration discovery](docs/configuration-discovery.md): what is scanned, recognised and masked, and the limits
- [Source discovery](docs/source-discovery.md): which C# patterns are recognised, what is left out, and the limitations
- [Applications and their dependencies](docs/application-attribution.md): which projects are applications, which results belong to each, and the limitations
- [What each dependency is](docs/dependency-classification.md): categories, products, what is grouped together, and the limitations
- [Security and accessibility of the panel](docs/security-and-accessibility.md): what protects you from hostile repository text, using the panel by keyboard, themes, and where it was checked
- [Developer setup, commands and folder map](docs/development.md)
- [Repository governance](docs/repository-governance.md): branch policy, required checks, review policy, provisioning
- [Architecture decision records](docs/adr/), starting with [ADR 0001: analyzer packaging](docs/adr/0001-analyzer-packaging.md)
- [Engineering governance](docs/governance/): constitution-linked architecture and engineering standards
- [Dependency register](docs/dependencies.md)
- [Security policy](SECURITY.md)
- [Contributing](CONTRIBUTING.md)

## Licence

Licensed under the [Apache License 2.0](LICENSE).
