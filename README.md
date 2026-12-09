# OutboundLens

OutboundLens is a Visual Studio Code extension that shows which external dependencies (HTTP APIs, databases, messaging, caches, storage) each deployable .NET application in a repository talks to, with source evidence for every claim. Analysis runs locally; no repository data leaves the machine.

**Status:** Feature 1, configuration discovery. **OutboundLens: Scan Workspace** lists the external destinations named in `appsettings*.json`, `web.config`, `app.config` and other .NET configuration, with secrets masked. Source code analysis and the application graph are not implemented yet.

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

- [Configuration discovery](docs/configuration-discovery.md): what is scanned, recognised and masked, and the limits
- [Developer setup, commands and folder map](docs/development.md)
- [Repository governance](docs/repository-governance.md): branch policy, required checks, review policy, provisioning
- [Architecture decision records](docs/adr/), starting with [ADR 0001: analyzer packaging](docs/adr/0001-analyzer-packaging.md)
- [Engineering governance](docs/governance/): constitution-linked architecture and engineering standards
- [Dependency register](docs/dependencies.md)
- [Security policy](SECURITY.md)
- [Contributing](CONTRIBUTING.md)

## Licence

Licensed under the [Apache License 2.0](LICENSE).
