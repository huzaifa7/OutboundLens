# Developing OutboundLens

This guide takes you from a clean checkout to a running extension. Every command runs from the repository root and behaves the same on Windows and Linux. CI runs the same commands, so a local run and a CI run behave identically.

## Prerequisites

| Tool              | Minimum version             | Notes                                                                                                                                                  |
| ----------------- | --------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Git               | 2.39                        |                                                                                                                                                        |
| Node.js           | 24 LTS                      | `.nvmrc` pins the major version (`nvm use`).                                                                                                           |
| npm               | 11                          | Ships with Node.js 24.                                                                                                                                 |
| .NET SDK          | 10.0.404, or a later 10.0.x | `global.json` pins the .NET 10 SDK line (`rollForward: latestFeature`). A newer major SDK (11 or later) is never used for builds, even when installed. |
| VS Code           | Current stable release      | The extension declares VS Code `^1.149.0`. The editor test harnesses download the current stable release themselves.                                   |
| GitHub CLI (`gh`) | 2.x, signed in              | Only for `provision:github` and `verify:github`. See [repository-governance.md](repository-governance.md).                                             |
| Xvfb (Linux only) | Any                         | A virtual display for the editor test harnesses, for example `sudo apt-get install xvfb`.                                                              |

The extension itself needs only a **.NET 10 or later runtime** on the user's machine, not the SDK. See [ADR 0001](adr/0001-analyzer-packaging.md).

`npm run setup` checks every prerequisite first. It stops with a message that names the missing or unsupported tool (see [Troubleshooting](#troubleshooting)).

## Quick start

```sh
git clone https://github.com/huzaifa7/OutboundLens.git
cd OutboundLens
npm run setup   # check prerequisites, then npm ci and a locked dotnet restore
npm run build   # contracts, analyzer, Webview, extension
npm run check   # format, lint, type check, contract freshness
npm test        # every test harness
```

Then open the folder in VS Code and press **F5** (**Run OutboundLens**). In the Extension Development Host window, run **OutboundLens: Open** from the Command Palette and choose **Check analyzer**. The panel shows "Analyzer connected (placeholder) v0.1.0".

## Commands

| Command                                                                                        | Does                                                                                                                                                                                                                                                        |
| ---------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `npm run setup`                                                                                | Runs the Node.js version check (`scripts/check-node.mjs`), then the toolchain prerequisite check (`scripts/check-prereqs.ts`), then `npm ci` and `dotnet restore --locked-mode` for the analyzer solution                                                   |
| `npm run build`                                                                                | Generates the contract types and validators, publishes the analyzer (`dotnet publish` → `src/extension/dist/analyzer`), then bundles the Webview and the extension                                                                                          |
| `npm run check`                                                                                | `format:check` + `lint` + `typecheck` + `contracts:check`                                                                                                                                                                                                   |
| `npm run format` / `format:check`                                                              | Prettier write/check, plus `dotnet format` / `dotnet format --verify-no-changes`                                                                                                                                                                            |
| `npm run lint`                                                                                 | ESLint, with zero warnings allowed                                                                                                                                                                                                                          |
| `npm run typecheck`                                                                            | `tsc -b` across all TypeScript projects, including `scripts/`                                                                                                                                                                                               |
| `npm run contracts:generate`                                                                   | Regenerates `src/contracts/src/generated/` from the JSON Schemas                                                                                                                                                                                            |
| `npm run contracts:check`                                                                      | Regenerates the contracts into a temporary folder and fails if the committed output differs                                                                                                                                                                 |
| `npm test`                                                                                     | Runs every harness below, in order                                                                                                                                                                                                                          |
| `npm run test:scripts-unit`                                                                    | Vitest project `scripts-unit`                                                                                                                                                                                                                               |
| `npm run test:extension-unit`                                                                  | Vitest project `extension-unit`                                                                                                                                                                                                                             |
| `npm run test:webview-unit`                                                                    | Vitest project `webview-unit` (jsdom)                                                                                                                                                                                                                       |
| `npm run test:analyzer-unit`                                                                   | `dotnet test` for `tests/analyzer-unit/…`                                                                                                                                                                                                                   |
| `npm run test:analyzer-integration`                                                            | Publishes the analyzer, then `dotnet test` for `tests/analyzer-integration/…` against the real process                                                                                                                                                      |
| `npm run test:extension-integration`                                                           | Builds, then `vscode-test --label extension-integration`. On Linux, run it under `xvfb-run -a`.                                                                                                                                                             |
| `npm run test:extension-e2e`                                                                   | Builds, then `vscode-test --label extension-e2e`. On Linux, run it under `xvfb-run -a`.                                                                                                                                                                     |
| `npm run package`                                                                              | `vsce package --no-dependencies`, writing `artifacts/outboundlens-<version>.vsix`. Needs `npm run build` first.                                                                                                                                             |
| `npm run package:verify`                                                                       | Checks the VSIX contents. It must contain `extension/dist/extension.js`, `extension/dist/webview/*`, `extension/dist/analyzer/OutboundLens.Analyzer.dll` and the licence, and no `src/`, `tests/`, `fixtures/`, `node_modules/`, `*.ts` or `*.map` entries. |
| `npm run provision:github -- [--owner X] [--name Y] [--dry-run] [--enable-code-scanning-gate]` | Creates or reconciles the GitHub repository's governance. See [repository-governance.md](repository-governance.md). Exit codes: 0 = success, 1 = failure, 2 = missing prerequisite, 3 = unsafe target.                                                      |
| `npm run verify:github -- [--owner X] [--name Y]`                                              | A read-only check of the live repository's governance                                                                                                                                                                                                       |

On Linux, run the whole suite with `xvfb-run -a npm test`.

## Release commands

| Command                                                                 | What it does                                                                                                                                                                                                              |
| ----------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `npm run release:install -- --vsix <file> --version <v> [--no-network]` | Installs the package into an empty profile of that VS Code build and uses it, watching for connections, secrets in logs and leftover processes. `--no-network` is for Linux only                                          |
| `npm run release:manifest`                                              | Writes the manifest of the package in `artifacts/`: every entry with its size and checksum, and the third-party list. It refuses an uncommitted tree unless `--allow-dirty` is given, and then marks the revision `local` |
| `npm run release:reproduce -- <folderA> <folderB>`                      | Compares the packages built in two checkouts of the same revision: same entries, same bytes, same manifest                                                                                                                |
| `npm run release:check`                                                 | Checks that the release records agree with each other and with the repository. It fails until the maintainer has signed the register. Exit codes: 0 consistent, 1 mismatch, 2 input missing                               |
| `npm run release:media`                                                 | Retakes the pictures of the listing page from the sample. Look at each one before committing it                                                                                                                           |
| `npm run release:icon`                                                  | Regenerates the extension icon                                                                                                                                                                                            |

## Release flow

1. Change the version in `src/extension/package.json`, then make the root `package.json`, `CHANGELOG.md`, the listing page, the checklist and the known issues agree (`release:check` names what differs).
2. `npm run build && npm run package && npm run package:verify && npm run release:manifest && npm run release:check`.
3. Merge, then run the **release-candidate** workflow by hand on the commit on `main`. It builds the package twice from two checkouts, compares them, and installs that one package on Linux and Windows with the minimum and the current VS Code. It has read-only permission and publishes nothing.
4. The maintainer settles the [release checklist](release/release-checklist.md) and follows [publishing](release/publishing.md).

## Folder map

| Path                           | Responsibility                                                                                                                                                                                                       |
| ------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `src/extension/`               | The VS Code extension host (TypeScript): command, Webview panel, message router, analyzer client, logging. It is bundled to `dist/extension.js`, and the VSIX is built from this folder.                             |
| `src/webview/`                 | The Webview UI (React 19), bundled into `src/extension/dist/webview/`                                                                                                                                                |
| `src/contracts/`               | The versioned contracts: canonical JSON Schemas (`schemas/`), conformance examples (`examples/`) and generated types and validators (`src/generated/`)                                                               |
| `src/analyzer/`                | The .NET analyzer: `OutboundLens.Analyzer.slnx`, the process (`src/OutboundLens.Analyzer`), the pure core (`src/OutboundLens.Analyzer.Core`) and configuration discovery (`src/OutboundLens.Analyzer.Configuration`) |
| `tests/extension-unit/`        | Vitest unit tests for the extension host modules and the contracts                                                                                                                                                   |
| `tests/webview-unit/`          | Vitest and React Testing Library tests for the Webview                                                                                                                                                               |
| `tests/extension-integration/` | Tests run inside VS Code against the real extension and analyzer                                                                                                                                                     |
| `tests/extension-e2e/`         | The walking skeleton end to end: command → Webview → analyzer                                                                                                                                                        |
| `tests/editor-support/`        | Shared helpers for the editor test suites. `tests/build-editor-tests.mjs` bundles those suites to CommonJS.                                                                                                          |
| `tests/analyzer-unit/`         | xUnit v3 unit tests for the analyzer core                                                                                                                                                                            |
| `tests/analyzer-integration/`  | xUnit v3 tests that run the published analyzer process                                                                                                                                                               |
| `tests/analyzer-shared/`       | Helpers linked into both analyzer test projects                                                                                                                                                                      |
| `tests/scripts-unit/`          | Vitest tests for the scripts and for repository policy (workflows, dependencies, fixtures, manifest, scope)                                                                                                          |
| `tests/fixtures/`              | Sample .NET repositories used as analysis inputs. They contain synthetic data only, are isolated from the build, and are excluded from CodeQL, Dependabot, ESLint and Prettier.                                      |
| `scripts/`                     | Repository automation: prerequisite checks, aggregate commands, contract generation, packaging, and GitHub provisioning and verification                                                                             |
| `.github/workflows/`           | CI, CodeQL, dependency review and the manual release candidate                                                                                                                                                       |
| `.github/ISSUE_TEMPLATE/`      | The feedback forms                                                                                                                                                                                                   |
| `samples/shop-demo/`           | A made-up .NET repository to try OutboundLens on                                                                                                                                                                     |
| `.github/dependabot.yml`       | Dependency update automation                                                                                                                                                                                         |
| `docs/`                        | Developer, governance and decision documentation (`adr/`, `governance/`)                                                                                                                                             |
| `specs/`, `.specify/`          | Spec Kit artefacts: specification, plan, tasks and evidence                                                                                                                                                          |
| `artifacts/`                   | Packaging output (`*.vsix`). Git ignores it.                                                                                                                                                                         |

## Running and debugging the extension

1. Run `npm run build` once. The launch configuration also runs it as its pre-launch task.
2. In VS Code, open **Run and Debug** and start **Run OutboundLens** (`.vscode/launch.json`). It launches an Extension Development Host with `--extensionDevelopmentPath=src/extension`.
3. In the new window, run **OutboundLens: Scan Workspace** with a folder open, for example `tests/fixtures/config-discovery`. See [configuration-discovery.md](configuration-discovery.md).
4. Logs appear in the **OutboundLens** output channel. They contain metadata only, and sensitive values are redacted.

The extension is disabled in Restricted Mode, so trust the folder you open in the development host.

## Analyzer environment allow-list

The extension starts the analyzer with an explicit environment and never passes its own environment through (FR-023a). It copies only the variables below, matching names case-insensitively, and always sets `DOTNET_CLI_TELEMETRY_OPTOUT=1` and `DOTNET_NOLOGO=1`. The list is `ANALYZER_ENVIRONMENT_ALLOW_LIST` in `src/extension/src/analyzer/environment.ts`.

| Variable                                             | Why                                               |
| ---------------------------------------------------- | ------------------------------------------------- |
| `PATH`                                               | To find `dotnet`, and `git` for ignored files     |
| `DOTNET_ROOT`, `DOTNET_ROOT(x86)`, `DOTNET_ROOT_X64` | To locate the .NET runtime                        |
| `TEMP`, `TMP`, `TMPDIR`                              | A temporary directory                             |
| `HOME`, `USERPROFILE`, `LOCALAPPDATA`                | User profile directories the runtime host expects |
| `SystemRoot`, `windir`, `ComSpec`                    | Needed by the Windows runtime host                |
| `LANG`, `LC_ALL`                                     | Locale                                            |

To use a specific runtime, set the **user** setting `outboundLens.dotnetPath` to the absolute path of `dotnet`. Workspace settings cannot change it.

## Line endings

`.gitattributes` stores every text file with LF line endings (`* text=auto eol=lf`). The exceptions are `*.cmd` and `*.bat`, which use CRLF. This keeps formatting and lint results identical on Windows and Linux. On Windows, Git may warn "CRLF will be replaced by LF": that is expected. Configure your editor to write LF (`.editorconfig` already asks for it).

## Troubleshooting

`npm run setup` prints one line per tool and stops with exit code 2 if any prerequisite fails.

| Message                                                     | Fix                                                                                                                      |
| ----------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------ |
| `Node.js 24 LTS or later is required (found X)`             | Install Node.js 24 LTS (`nvm install 24 && nvm use`).                                                                    |
| `Git is not installed` / `Git is unsupported (found X)`     | Install Git 2.39 or later.                                                                                               |
| `Node.js is unsupported (found X)`                          | Install Node.js 24 LTS or later.                                                                                         |
| `npm is unsupported (found X)`                              | Run `npm install -g npm@11`, or use the npm that ships with Node.js 24.                                                  |
| `The .NET SDK is not installed`                             | Install the .NET 10 SDK (10.0.404 or a later 10.0.x) from <https://dotnet.microsoft.com/download/dotnet/10.0>.           |
| `No installed .NET SDK satisfies global.json`               | Only other SDK lines are installed (for example .NET 11). Install a .NET 10.0.x SDK at or above 10.0.404 alongside them. |
| `The .NET SDK is unsupported (found X)`                     | Same fix: install a .NET 10.0.x SDK at or above 10.0.404.                                                                |
| `xvfb-run is not installed`                                 | Linux only: `sudo apt-get install xvfb`, then run the editor tests under `xvfb-run -a`.                                  |
| `Build output missing (…). Run npm run build first.`        | `npm run package` needs a build. Run `npm run build`.                                                                    |
| `No VSIX in artifacts`                                      | Run `npm run package` before `npm run package:verify`.                                                                   |
| `Published analyzer not found …`                            | The analyzer integration tests need the published analyzer. Run `npm run build`.                                         |
| **OutboundLens: Open** reports `analyzer.runtime_not_found` | Install the .NET 10 runtime or later, or set the user setting `outboundLens.dotnetPath`.                                 |
