# Quickstart & Validation Guide: Feature 0

This guide shows how to prove that F0 meets its spec. The commands themselves are defined in [contracts/developer-commands.md](contracts/developer-commands.md).

## Prerequisites

| Tool | Version | Check |
|---|---|---|
| Git | 2.40+ | `git --version` |
| Node.js | 24 LTS (`.nvmrc`) | `node -v` |
| npm | 11+ | `npm -v` |
| .NET SDK | 10.0.404 or a later 10.0.x (`global.json` selects a .NET 10 SDK even when newer SDKs are installed) | `dotnet --list-sdks` |
| VS Code | Current stable (≥ the `engines.vscode` value) | `code --version` |
| GitHub CLI | Recent, authenticated with the `repo` and `workflow` scopes (needed for provisioning only) | `gh auth status` |
| Linux only | `xvfb`, for the VS Code test harnesses | `which xvfb-run` |

## 1. Provision the repository (Stage B; the maintainer runs this once)

```bash
npm ci                                  # scripts toolchain from Stage A
npm run provision:github -- --dry-run   # prints the planned actions, changes nothing
npm run provision:github
npm run verify:github                   # expect PASS on every line, except "PENDING code_scanning gate"; exit 0
# after PR #1 merges and CodeQL has analysed main:
npm run provision:github -- --enable-code-scanning-gate
npm run verify:github                   # now every line PASS
```

Expected:

- `https://github.com/<owner>/OutboundLens` exists, is public, and has `main` as its default branch.
- `git remote get-url origin` points to it.
- Re-running the command reports `unchanged` or `skipped` for every step (SC-002).

Negative checks: each case is covered by an automated scripts-unit test with a fake `gh`.

| Case | Expected |
|---|---|
| `gh` not installed or not authenticated | Exit code 2. The message names the missing prerequisite. Nothing is created. |
| `origin` points to another repository | Exit code 3. The remote configuration is unchanged. |
| A repository with that name exists but is unrelated | Exit code 3. Nothing is pushed or modified. |
| A previous run was interrupted after creation | A re-run completes the remaining steps. |

## 2. Governance gates (run against the live repository after Stage B)

| # | Action | Expected | Spec |
|---|---|---|---|
| G1 | `git push origin main`, with a local commit on `main` | Rejected by the ruleset | FR-006, SC-003 |
| G2 | `git push --force origin main` | Rejected | FR-006 |
| G3 | `git push origin --delete main` | Rejected | FR-006 |
| G4 | Open a PR whose CI fails on purpose (e.g. a failing smoke test on a throwaway branch) | Merge blocked: `ci-required` is failing | FR-007 |
| G5 | Open a PR that adds a dependency with a known high-severity vulnerability (e.g. an old `lodash` version) | `dependency-review` fails and the merge is blocked | FR-011 |
| G6 | Open a PR with all checks green and no reviews | Merge allowed with no approval required | FR-008 |
| G7 | Repeat G1 to G4 as the repository owner and administrator | Still blocked, because there is no bypass | Clarification Q2 |
| G8 | Push a commit to a feature branch that has no PR | No CI run appears | FR-014, SC-004 |
| G9 | Actions → CI → Run workflow on a feature branch | CI runs on that branch | FR-014 |

Record the results, with links to the rejected pushes and the blocked PRs, in the F0 PR description as evidence.

## 3. Clean-checkout developer flow (SC-005: under 30 minutes)

Run on Windows and on Linux:

```bash
git clone https://github.com/<owner>/OutboundLens && cd OutboundLens
npm run setup
npm run build
npm run check
npm test
npm run package && npm run package:verify
```

Expected:

- Every command exits with code 0.
- `artifacts/outboundlens-<version>.vsix` exists.
- `src/extension/dist/analyzer/OutboundLens.Analyzer.dll` exists.

## 4. Walking skeleton in the Extension Development Host

1. Open the repository in VS Code and press F5 (**Run OutboundLens**).
2. In the development host, run **OutboundLens: Open** from the Command Palette.
3. **Expected**: the OutboundLens panel opens, and the status shows "Analyzer not checked yet.". The host/Webview handshake (`webview/ready`, ping/pong) happens without a visible status; the Output channel records it.
4. Press **Check analyzer**.
5. **Expected**: "Analyzer connected (placeholder) v0.1.0". The button keeps keyboard focus, so Enter checks again.
6. Open Output → **OutboundLens**. You should see structured entries such as `extension.activated`, `panel.opened`, `webview.message_received` (type and request ID only), `analyzer.stderr` (the analyzer's own `analyzer.started`, `request.handled` and `analyzer.stopped` events) and `analyzer.health`. They contain metadata only, with no payloads or secrets. The host/Webview ping round-trip runs only from the editor test harnesses.
7. Switch to the light, dark and high-contrast themes. The panel should stay readable and be operable by keyboard alone.
8. Failure path: set `outboundLens.dotnetPath` (in User settings) to a non-existent path, then press **Check analyzer**. Expected: the panel shows an actionable `analyzer.runtime_not_found` diagnostic, and the extension stays responsive.

## 5. Harness smoke-test map (FR-029, SC-006, SC-007, SC-008)

| Harness | Minimum smoke and negative tests |
|---|---|
| scripts-unit | Provisioning decision table (new, existing related, unrelated, wrong origin, unauthenticated, interrupted). The ruleset payload matches the contract. Workflow YAML rules (SHA pins, triggers, permissions, no path filters). |
| extension-unit | Validators accept the valid examples and reject the invalid ones. NDJSON framing handles partial chunks, oversize lines and multiple lines. The redactor masks secret keys, URL userinfo and the canary. The CSP builder produces the expected policy with a fresh nonce. The forbidden-property scan of the domain schemas. |
| webview-unit | The App sends `webview/ready` on mount. It answers `host/ping` with a matching `webview/pong`. It ignores and reports invalid messages. It renders health and error states as text. |
| analyzer-unit | `health` returns `placeholder: true`. Unknown method → `method_not_found`. Major version 2 → `unsupported_protocol_version`. Malformed JSON → `parse_error` with id `null`. An extra property → `invalid_request`. The shared contract examples pass or fail as labelled. |
| analyzer-integration | A real process returns a schema-valid health response through stdin/stdout. stdout contains only protocol lines. stderr logs are JSON. Invalid input produces error responses and exit code 0. No canary appears in any output. |
| extension-integration | The extension activates on its command. The analyzer client round-trip against the built analyzer is validated. A missing runtime path gives `analyzer.runtime_not_found`, and the activation stays healthy. |
| extension-e2e | `outboundLens.open` → `whenPanelReady()` → `pingWebview()` succeeds. Requesting analyzer health shows `state: ok` with `placeholder: true`. An injected invalid Webview message is rejected. The captured log output contains no canary. |

All seven harnesses run in the `build-test` job on `ubuntu-latest` and `windows-latest`, and both legs must pass for `ci-required` to pass.

## 6. Scope guard (FR-032, SC-009)

- The analyzer exposes only the `health` method.
- No project references Roslyn (`Microsoft.CodeAnalysis*`).
- No code reads repository files (the `vscode.workspace.fs`/`findFiles` APIs are not used).
- A scripts-unit test asserts the first two points.
