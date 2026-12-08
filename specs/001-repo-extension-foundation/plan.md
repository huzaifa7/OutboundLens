# Implementation Plan: Repository and Extension Foundation (Feature 0)

**Branch**: `001-repo-extension-foundation` | **Date**: 2026-12-08 | **Spec**: [spec.md](spec.md)

**Input**: Feature specification from `specs/001-repo-extension-foundation/spec.md`

## Summary

Feature 0 sets up a governed, public, Apache-2.0 GitHub repository for OutboundLens and a runnable walking skeleton that crosses every architecture boundary, without any business discovery.

The repository side works like this:

- A scripted, idempotent provisioning command uses `gh` to create the remote, connect it as `origin` and push the initial commit.
- The same command applies a `main` ruleset with no administrator bypass.
- Required checks are CI, CodeQL and Dependency Review (high or above), and Dependabot covers npm, NuGet and GitHub Actions.
- A verification command proves the live settings match the governance contract.

The code side works like this:

- An npm-workspaces monorepo holds a TypeScript extension host, a React Webview, and language-neutral JSON Schema contracts.
- A separate .NET 10 analyzer process speaks newline-delimited JSON over stdin/stdout and returns a clearly marked placeholder health response.
- Host↔Webview and host↔analyzer messages are validated at runtime against the shared schemas.
- Six test harnesses, plus a scripts harness, each have smoke tests and run in CI on Linux and Windows.

## Technical Context

**Language/Version**:
- TypeScript (strict, latest stable at implementation) on Node.js 24 LTS for tooling.
- The extension runtime is the Node bundled with VS Code.
- C# on .NET 10 (LTS) for the analyzer: `net10.0` target, built with the .NET 10 SDK, pinned in `global.json` to `10.0.404` with `rollForward: latestFeature` (10.0.x only).

**Primary Dependencies**:
- Extension: VS Code Extension API.
- Webview: React 19.
- Bundling: esbuild for the extension and Webview bundles.
- Runtime validation: Ajv, using standalone pre-compiled validators so the Webview CSP needs no `unsafe-eval`.
- Type generation: `json-schema-to-typescript` as a build-time dependency.
- Packaging: `@vscode/vsce`.
- Analyzer: the .NET BCL only (System.Text.Json source generation). Roslyn is not referenced until Feature 1.

**Storage**: N/A. There is no persisted state in F0.

**Testing**:
- Vitest for extension-unit, webview-unit and scripts-unit; the Webview tests also use React Testing Library and jsdom.
- `@vscode/test-cli` and `@vscode/test-electron` (Mocha 11) for extension-integration and extension-e2e. The `.test.ts` suites are bundled to CommonJS (`tests/build-editor-tests.mjs` → `out/editor-tests/`), because the extension host loads `vscode` only through `require()`.
- xUnit v3 on Microsoft.Testing.Platform for analyzer-unit and analyzer-integration; `xunit.v3` is the only NuGet dependency. Cross-language contract validation runs the generated Ajv validators from the C# tests through `scripts/validate-contract.ts`. JsonSchema.Net was rejected because its binaries since 9.0 ship under the Open Source Maintenance Fee EULA.

**Target Platform**:
- VS Code current stable: `engines.vscode` is set to the stable release at F0 completion (1.149.0 at planning time).
- Supported OSes: Windows and Linux (x64). macOS is not tested.
- The analyzer is framework-dependent and needs the .NET 10+ runtime.

**Project Type**: A VS Code extension with an out-of-process analyzer, in a monorepo of npm workspaces plus a .NET solution.

**Performance Goals**:
- Extension activation under 500 ms, measured from the bundle's first statement until `activate()` returns. Activation is lazy, on command only.
- Analyzer health round-trip under 3 s, including cold process start on CI runners.
- The full CI pipeline finishes in 20 minutes or less.

**Constraints**:
- Local-only: no network calls from the extension or analyzer.
- Webview CSP: `default-src 'none'`, scripts by nonce, no `unsafe-eval`.
- stdout carries protocol messages only.
- No secrets in logs.
- Workflows use least privilege.
- The extension is disabled in untrusted workspaces.

**Scale/Scope**:
- A walking skeleton: 1 command, 1 Webview panel, 1 analyzer method (`health`).
- About 6 contract schemas.
- 2 fixture repositories.

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-checked after Phase 1 design.*

| Principle | Gate | Pre-research | Post-design |
|---|---|---|---|
| I — Product integrity | Contracts model only Application, ExternalDependency, Attribution, SourceEvidence, Category and Diagnostic. There are no class, method or call-graph nodes or edges. Fixtures include test projects that must be excluded. | PASS | PASS: [data-model.md](data-model.md) §2 and [contracts/domain-records.md](contracts/domain-records.md). Containing type and member are optional evidence fields only. |
| II — Evidence-based analysis | Evidence, confidence and diagnostic semantics are defined. F0 makes no runtime claims. | PASS | PASS: the confidence enum is `confirmed`/`inferred`/`unresolved`, and the health response sets `placeholder: true`. |
| III — Local-first privacy and security | No network access. Secrets are redacted. CSP, allow-lists and schema validation apply. Least-privilege CI. No secrets exposed to fork PRs. | PASS | PASS: see [research.md](research.md) R6, R7, R9 and R11. The `dotnetPath` setting is machine-scoped, the extension is disabled in untrusted workspaces, and a canary-secret log test covers redaction. |
| IV — Architectural discipline | Separate host, Webview, contracts and analyzer. The analyzer runs out of process and has no VS Code or UI dependencies. Contracts are versioned. | PASS | PASS: the project structure below, plus [contracts/analyzer-protocol.md](contracts/analyzer-protocol.md) (NDJSON with semver negotiation). |
| V — Test-first engineering | Every harness has failing-first smoke tests. Negative paths are covered: malformed messages and analyzer failure modes. | PASS | PASS: the test matrix is in [quickstart.md](quickstart.md). The provisioning logic is unit-tested with a fake `gh` runner, which is a genuine external boundary. |
| VI — Quality and operational excellence | CI gates are enforced by a ruleset. Dependencies are vetted. Warnings are treated as errors. Diagnostics are actionable. | PASS | PASS: an aggregator required-check job, `TreatWarningsAsErrors`, NuGet lock files with locked-mode restore, and `npm ci`. Every dependency, including GitHub Actions, is vetted in `docs/dependencies.md`, and a test enforces it. Progress and cancellation are not applicable in F0, which has only a bounded health check; they are deferred to Feature 1. |
| VII — Specification and change governance | The foundation is completed before Feature 1. F0 contains no business functionality. | PASS | PASS: the analyzer exposes only `health`, and Roslyn is not referenced. |

**Recorded deviations (minor naming, allowed by spec FR-017)**:
1. `OutboundLens.Analyzer.slnx` replaces `.sln`, because `.slnx` is the .NET 10 default and merges cleanly.
2. A `tests/scripts-unit/` harness is added for the provisioning and verification scripts.
3. A `.gitattributes` file is added to normalise line endings across Windows and Linux.

None of these is a constitutional exception.

## Project Structure

### Documentation (this feature)

```text
specs/001-repo-extension-foundation/
├── spec.md
├── plan.md              # This file
├── research.md          # Phase 0: decisions R1–R14
├── data-model.md        # Phase 1: entities, fields, validation, state
├── quickstart.md        # Phase 1: validation guide and AC → check mapping
├── contracts/
│   ├── analyzer-protocol.md        # Host ↔ analyzer NDJSON protocol v1
│   ├── webview-messages.md         # Host ↔ Webview message allow-list v1
│   ├── domain-records.md           # Application/dependency/evidence schemas v1
│   ├── repository-governance.md    # Ruleset, required checks, security settings
│   └── developer-commands.md       # Root npm script command contract
├── checklists/          # requirements.md, governance-ci.md
├── evidence/            # live governance, provisioning, clean-checkout and SC evidence for PRs
└── tasks.md             # Phase 2 (/speckit-tasks)
```

### Source Code (repository root)

```text
.github/
├── workflows/
│   ├── ci.yml                    # lint + build-test matrix (ubuntu, windows) + ci-required gate
│   ├── codeql.yml                # javascript-typescript, csharp, actions + codeql-required gate
│   └── dependency-review.yml     # fail-on-severity: high + licence allow-list
├── codeql/codeql-config.yml      # paths-ignore: tests/fixtures
└── dependabot.yml                # npm, nuget, github-actions (weekly)
.vscode/
├── launch.json                   # "Run OutboundLens" (Extension Development Host)
├── tasks.json
└── extensions.json
.specify/                         # Spec Kit config + memory/constitution.md
specs/                            # Spec Kit feature artefacts
docs/
├── governance/                   # constitution-linked architecture & engineering standards
├── development.md                # setup, commands, folder map
├── dependencies.md               # dependency vetting register (npm, NuGet, GitHub Actions)
├── repository-governance.md      # branch policy, required checks, review policy
└── adr/0001-analyzer-packaging.md
scripts/
├── provision-github.ts           # idempotent remote creation + governance
├── verify-github.ts              # asserts live settings match governance contract
├── check-node.mjs                # plain-JS Node ≥ 24 bootstrap check
├── check-prereqs.ts              # toolchain prerequisite check
├── generate-contracts.ts         # JSON Schema → TS types + standalone Ajv validators
├── package-verify.ts             # asserts VSIX contents
└── lib/                          # gh runner abstraction, git helpers, ruleset spec
src/
├── contracts/                    # @outboundlens/contracts
│   ├── schemas/                  # JSON Schema 2020-12 (canonical, versioned)
│   ├── examples/{valid,invalid}/ # shared conformance examples (TS + C# tests)
│   └── src/                      # generated types + precompiled Ajv validators
├── extension/                    # VS Code extension (VSIX manifest package.json)
│   └── src/
│       ├── extension.ts          # activate/deactivate, command registration
│       ├── panel/                # Webview panel, CSP/nonce, message router
│       ├── analyzer/             # process client: spawn, NDJSON framing, timeout
│       └── logging/              # redacting structured logger → LogOutputChannel
├── webview/                      # @outboundlens/webview (React)
│   └── src/                      # App, message bridge, validation
└── analyzer/
    ├── OutboundLens.Analyzer.slnx
    ├── src/
    │   ├── OutboundLens.Analyzer/       # exe: stdin/stdout loop, stderr JSON logs
    │   └── OutboundLens.Analyzer.Core/  # protocol models, dispatcher, health handler (no I/O)
tests/
├── scripts-unit/                 # Vitest: provisioning/verify logic with fake gh
├── extension-unit/               # Vitest: validators, framing, logger redaction, CSP
├── extension-integration/        # VS Code host: activation, analyzer round-trip
├── extension-e2e/                # VS Code host: command → Webview → ping/pong → health shown
├── webview-unit/                 # Vitest + RTL: bridge, rendering, rejection
├── analyzer-unit/OutboundLens.Analyzer.UnitTests/
├── analyzer-integration/OutboundLens.Analyzer.IntegrationTests/
└── fixtures/
    ├── Directory.Build.props     # stops inheritance of repo build settings
    ├── Directory.Packages.props  # disables central package management
    ├── basic-webapi/             # web app + appsettings (synthetic canary secret)
    └── worker-with-tests/        # worker + class library + excluded test project
.editorconfig  .gitattributes  .gitignore  .nvmrc  global.json
Directory.Build.props  Directory.Packages.props  nuget.config
eslint.config.mjs  .prettierrc.json  vitest.config.ts  .vscode-test.mjs  tsconfig.base.json
package.json  package-lock.json  README.md  LICENSE  SECURITY.md  CONTRIBUTING.md
```

**Structure Decision**:
- **npm workspaces** hold the TypeScript packages: `src/contracts`, `src/extension` and `src/webview`.
- **A .NET solution** in `src/analyzer` holds the analyzer and lists both analyzer test projects.
- **Tests** sit outside the source folders, one directory per harness, as FR-017 requires.
- **Build output** goes to `src/extension/dist/`:
  - `extension.js`
  - `webview/` (the bundled UI)
  - `analyzer/` (the `dotnet publish` output)

  The development launch and the VSIX therefore use one layout.
- **Packages** are written to `artifacts/` (git-ignored).

## Delivery sequencing

`main` starts with no commits, so provisioning must come before the governed PR flow:

1. **Stage A — local bootstrap on `main`, with no remote yet:**
   - Add the repository hygiene files: README, LICENSE, `.gitignore`, `.gitattributes`, `.editorconfig`, and the Spec Kit and governance docs.
   - Add the root `package.json` with the scripts toolchain.
   - Build the provisioning and verify scripts test-first, using the scripts-unit harness.
   - Make the initial commit.
2. **Stage B — provision:**
   - `npm run provision:github` creates the public repository, sets `origin`, pushes `main` and sets it as the default branch.
   - It applies the `main` ruleset and the security settings.
   - `npm run verify:github` must then pass.
3. **Stage C — governed delivery:**
   - All remaining F0 work happens on `001-repo-extension-foundation` and lands through a PR: workflows, Dependabot, contracts, extension, Webview, analyzer, harnesses, fixtures, packaging and docs.
   - Workflows added in a PR run on that PR, so the first PR itself proves that the required checks run and gate merging.
   - The negative governance checks in [quickstart.md](quickstart.md) §2 are run against the live repository.

## Complexity Tracking

No constitutional violations, so nothing needs justifying.
