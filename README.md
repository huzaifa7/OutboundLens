# OutboundLens

OutboundLens is a Visual Studio Code extension that shows which external dependencies (HTTP APIs, databases, messaging, caches, storage) each deployable .NET application in a repository talks to, with source evidence for every claim. Analysis runs locally; no repository data leaves the machine.

**Status:** Feature 0 — foundation. The repository, governance, CI and a walking skeleton (extension host ↔ Webview ↔ .NET analyzer) are in place. No dependency discovery is implemented yet.

## Documentation

- [Developer setup and commands](docs/development.md)
- [Repository governance](docs/repository-governance.md): branch policy, required checks, review policy
- [Engineering governance](docs/governance/): constitution-linked architecture and engineering standards
- [Security policy](SECURITY.md)
- [Contributing](CONTRIBUTING.md)

## Licence

Licensed under the [Apache License 2.0](LICENSE).
