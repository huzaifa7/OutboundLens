# Contract: Root Developer Commands

Every command runs from the repository root, works the same on Windows and Linux, and exits non-zero on failure. CI calls these same scripts, so a local run and a CI run behave identically (FR-019).

| Command | Does |
|---|---|
| `npm run setup` | The Node version check (`scripts/check-node.mjs`), then the toolchain prerequisite check (`scripts/check-prereqs.ts`), then `npm ci` and `dotnet restore --locked-mode` for the analyzer solution |
| `npm run build` | Generates the contract types and validators, then builds the extension, the Webview, and the analyzer (`dotnet publish` → `src/extension/dist/analyzer`) |
| `npm run check` | `format:check` + `lint` + `typecheck` + `contracts:check` |
| `npm run format` / `format:check` | Prettier write/check, plus `dotnet format` / `dotnet format --verify-no-changes` |
| `npm run lint` | ESLint (zero warnings allowed) |
| `npm run typecheck` | `tsc -b` across all TypeScript projects, including `scripts/` |
| `npm run contracts:check` | Regenerates the contract types and validators into a temporary folder and fails if the committed output differs |
| `npm test` | Runs every harness below in order |
| `npm run test:scripts-unit` | Vitest project `scripts-unit` |
| `npm run test:extension-unit` | Vitest project `extension-unit` |
| `npm run test:webview-unit` | Vitest project `webview-unit` |
| `npm run test:analyzer-unit` | `dotnet test tests/analyzer-unit/...` |
| `npm run test:analyzer-integration` | `dotnet test tests/analyzer-integration/...` (requires `npm run build` first) |
| `npm run test:extension-integration` | `vscode-test --label extension-integration` (on Linux, run under `xvfb-run -a`) |
| `npm run test:extension-e2e` | `vscode-test --label extension-e2e` |
| `npm run package` | `vsce package --no-dependencies`, writing `artifacts/outboundlens-<version>.vsix` |
| `npm run package:verify` | Checks the VSIX contents: it must contain `extension/dist/extension.js`, `extension/dist/webview/*`, `extension/dist/analyzer/OutboundLens.Analyzer.dll` and `LICENSE`, and must contain no `src/`, `tests/`, `fixtures/`, `*.ts` or `*.map` files |
| `npm run provision:github -- [--owner X] [--name Y] [--dry-run] [--enable-code-scanning-gate]` | See [repository-governance.md](repository-governance.md). `--enable-code-scanning-gate` adds the CodeQL ruleset rule after the first analysis on `main`. Exit codes: 0 = success, 1 = failure, 2 = missing prerequisite, 3 = unsafe target (unrelated repository or wrong origin). |
| `npm run verify:github -- [--owner X] [--name Y]` | Read-only governance check |

The VS Code launch configuration **Run OutboundLens** (`.vscode/launch.json`) runs `npm run build` as its pre-launch task. It then opens an Extension Development Host where the **OutboundLens: Open** command (`outboundLens.open`) is available.
