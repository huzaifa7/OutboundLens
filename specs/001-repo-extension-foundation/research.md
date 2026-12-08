# Research: Repository and Extension Foundation (Feature 0)

**Date**: 2026-12-08 | **Plan**: [plan.md](plan.md)

Each section records a decision, the reasons for it, and the alternatives considered. Together they settle every technical unknown the plan depends on. Choices that are already fixed by the constitution or the architecture reference are not re-argued here: TypeScript, React, .NET 10, an out-of-process analyzer, and JSON over stdin/stdout.

---

## R1. Package manager and monorepo layout

- **Decision**: Use npm workspaces (npm 11, Node 24 LTS), with one root `package-lock.json`. The workspaces are `src/contracts`, `src/extension` and `src/webview`. Each one is declared only when its `package.json` is created, so the root starts with `workspaces: []` at Stage A. `.nvmrc` pins Node 24.
- **Rationale**:
  - It needs no extra tooling.
  - Dependabot, Dependency Review and `npm ci` all support it natively.
  - A single lockfile keeps reproducible installs simple on Windows and Linux.
- **Alternatives considered**:
  - pnpm: a stricter dependency graph and faster installs, but one more tool to install, and worse friction with `vsce` and symlinks on Windows.
  - Yarn Berry: Plug'n'Play makes the VS Code test tooling more complicated.

## R2. Contract source of truth and runtime validation

- **Decision**:
  - Canonical contracts are **JSON Schema 2020-12** files in `src/contracts/schemas/`, versioned with semver in `$id` and in a `protocolVersion` field.
  - TypeScript types are generated at build time with `json-schema-to-typescript`, and CI fails if the generated output is stale.
  - Runtime validation in the host and Webview uses **Ajv standalone code generation**: the validators are compiled to plain JS at build time.
  - The .NET analyzer uses strict System.Text.Json source-generated models with `UnmappedMemberHandling.Disallow` and required members.
  - Shared `examples/valid` and `examples/invalid` documents are checked by both the TypeScript tests and the C# tests. The C# side validates against the schemas by running the same generated Ajv validators through `scripts/validate-contract.ts` (`tests/analyzer-shared/ContractOracle.cs`). JsonSchema.Net was rejected during implementation because its binaries since 9.0 ship under the Open Source Maintenance Fee EULA rather than MIT.
- **Rationale**:
  - JSON Schema is language-neutral (Principle IV) and versionable.
  - Precompiled Ajv validators avoid `new Function`, so the Webview CSP needs no `unsafe-eval` (Principle III).
  - The shared examples are executable proof that both sides agree on the contract.
- **Alternatives considered**:
  - Zod as the source of truth: TS-centric, so C# would drift, and Zod's runtime JIT is CSP-sensitive.
  - Protobuf or gRPC: too heavy for stdin/stdout JSON, and it conflicts with the agreed JSON protocol.
  - Hand-written types on both sides: no single source of truth.

## R3. Host ↔ analyzer framing and lifecycle

- **Decision**:
  - Messages are newline-delimited JSON (NDJSON) in UTF-8, one message per line. stdout is for protocol messages only. stderr carries JSON-lines logs.
  - Each request has an `id`, and the response echoes it.
  - The maximum line size is 1 MiB in F0. The limit is a constant, so it can be raised later.
  - In F0 the host spawns one analyzer process per invocation with `shell: false` and an argument array. A 15 s timeout kills the process tree. The client API is request/response, so a long-lived process can be introduced later without changing callers.
  - **Child environment (FR-023a)**: the host builds an explicit environment from an allow-list and does not inherit `process.env` wholesale:
    - `PATH`
    - `DOTNET_ROOT`, `DOTNET_ROOT(x86)` and `DOTNET_ROOT_X64`
    - `TEMP`, `TMP` and `TMPDIR`
    - `HOME`, `USERPROFILE` and `LOCALAPPDATA`
    - `SystemRoot`, `windir` and `ComSpec` (needed by the Windows runtime host)
    - `LANG` and `LC_ALL`

    It also sets `DOTNET_CLI_TELEMETRY_OPTOUT=1` and `DOTNET_NOLOGO=1`. The allow-list is a single exported constant, documented in `docs/development.md`. An extension-unit test asserts that a planted `OUTBOUNDLENS_CANARY_SECRET_9f3c` variable is not passed through.
- **Rationale**:
  - JSON serialisation escapes newlines, so NDJSON framing is unambiguous and trivially testable.
  - A per-invocation process is the simplest lifecycle for a health check.
- **Alternatives considered**:
  - LSP-style `Content-Length` headers: more robust for binary payloads, but more parsing code and not needed.
  - A long-lived process: deferred to Feature 1, where scan progress and cancellation justify it.

## R4. Protocol versioning

- **Decision**:
  - `protocolVersion` is a `MAJOR.MINOR` string, starting at `1.0`.
  - The analyzer accepts any request with the same major version and replies with its own version.
  - A different major version gets the error `unsupported_protocol_version`, with `supportedVersions` listed.
  - The host rejects responses whose major version differs from its own.
- **Rationale**: This allows additive changes (minor) without lockstep releases, while incompatible changes fail fast with an actionable diagnostic (FR-026).
- **Alternatives considered**:
  - Exact version match: brittle.
  - No negotiation: violates Principle IV, which requires versioned contracts.

## R5. Analyzer packaging and runtime strategy (FR-031)

- **Decision**:
  - The analyzer is **framework-dependent**, built as a portable `net10.0` DLL with `RollForward=Major`, so it runs on .NET 10 or any newer runtime.
  - It ships in a single cross-platform VSIX under `dist/analyzer/`.
  - The host finds the runtime through the machine-scoped `outboundLens.dotnetPath` setting, or failing that `dotnet` on `PATH`.
  - If no runtime is found, or none is 10 or later, the user gets an actionable diagnostic.
  - The decision is recorded in `docs/adr/0001-analyzer-packaging.md`.
- **Rationale**:
  - Target users analyse .NET repositories, so the vast majority already have a recent runtime.
  - One VSIX avoids a per-OS publish matrix.
  - The VSIX stays small (under 5 MB versus about 70 MB per OS).
  - Roslyn, coming in Feature 1, has no trimming or self-contained compatibility risk this way.
- **Alternatives considered**:
  - Self-contained, platform-specific VSIXs (`vsce --target win32-x64 linux-x64`): zero prerequisites, but about 70 MB each and a separate build per OS.
  - Acquiring the runtime through the .NET Install Tool extension: adds an extension dependency and a network download. Revisit if users report missing runtimes, or before Marketplace publication.
- **Revisit trigger**: Marketplace publishing, or user reports of missing or older runtimes.

## R6. Webview security

- **Decision**:
  - The CSP is `default-src 'none'; script-src 'nonce-<random>'; style-src ${cspSource}; img-src ${cspSource} data:; font-src ${cspSource}`.
  - The nonce comes from `crypto.randomBytes`, and a fresh one is generated per render.
  - `localResourceRoots` is limited to `dist/webview`.
  - `enableScripts: true` is set, `retainContextWhenHidden` is not, and no command URIs are enabled.
  - All messages in either direction pass an allow-list plus schema validation. Rejected messages are logged with their type and reason only, never the payload.
  - React renders text without HTML, and `dangerouslySetInnerHTML` is banned by an ESLint rule.
- **Rationale**: Principle III, and the engineering standards §4.3 security tests.
- **Alternatives considered**: A permissive CSP with `unsafe-inline` styles — unnecessary, since esbuild emits a CSS file.

## R7. Workspace trust and settings scope

- **Decision**:
  - Set `capabilities.untrustedWorkspaces.supported: false` and `virtualWorkspaces: false`.
  - `outboundLens.dotnetPath` has `"scope": "machine"`, so workspace settings cannot redirect the extension to execute an arbitrary binary.
- **Rationale**:
  - Request only the capabilities that are needed (Principle III).
  - A workspace-controlled executable path would be a code-execution vector.
- **Alternatives considered**: `supported: "limited"`. Revisit in Feature 1, when static-only analysis of untrusted repositories may be desirable.

## R8. Branch protection mechanism

- **Decision**: Use a **repository ruleset** named `main-protection`, targeting `~DEFAULT_BRANCH` with enforcement `active` and an **empty `bypass_actors`** list. Its rules are:
  - `deletion`
  - `non_fast_forward`
  - `pull_request`, with `required_approving_review_count: 0` and dismiss-stale off
  - `required_status_checks`, requiring `ci-required`, `codeql-required` and `dependency-review`, all from the GitHub Actions integration, with `strict: false`
  - `code_scanning`, requiring the `CodeQL` tool with `security_alerts_threshold: high_or_higher` and `alerts_threshold: errors`

  The provisioning script creates the ruleset or updates it by name, so it is idempotent.
- **Two-phase application (analysis U4)**:
  - **Why**: the `code_scanning` rule evaluates CodeQL results, and `main` has none until the first CodeQL run after PR #1 merges. With no bypass allowed (FR-006), applying the rule up front could block PR #1 permanently.
  - **Initial provisioning**: applies the **base** ruleset, which has every rule except `code_scanning`.
  - **Enabling the gate**: `provision:github --enable-code-scanning-gate` adds the rule, producing the **gated** ruleset. It refuses unless `main` has a completed CodeQL analysis.
  - **Verification**: `verify:github` reports `PENDING` while no analysis exists, and `FAIL` if an analysis exists but the rule is still absent.
  - **Until the gate is on**: the required `codeql-required` check alone gates merges.
- **Rationale**:
  - An empty bypass list binds administrators and the owner, as clarification Q2 requires.
  - Rulesets are API-first and support code-scanning merge protection.
  - `strict: false` avoids forced branch updates for a solo maintainer, and CI still runs on `main` after every merge.
- **Alternatives considered**: Classic branch protection with `enforce_admins: true`. It works, but it lacks the code-scanning rule and is the older API.

## R9. Required-check stability

- **Decision**:
  - Each workflow ends with an **aggregator job** that has a stable name: `ci-required` and `codeql-required`.
  - The aggregator uses `needs: [...]` and `if: always()`, and fails unless every needed job succeeded.
  - `dependency-review` is a single job.
  - No `paths` filters are used on any workflow that produces a required check.
  - `verify:github` asserts that the ruleset lists exactly these names.
- **Rationale**:
  - Matrix job names, such as `build-test (windows-latest)`, can then change without editing the ruleset.
  - Path filters would leave required checks pending forever.
- **Alternatives considered**: Requiring every matrix job by name — brittle (engineering standards §1).

## R10. CI design

- **Decision** — `ci.yml`:
  - **Triggers**: `pull_request` (branches: `main`), `push` (branches: `main`) and `workflow_dispatch`. There is no automatic trigger on feature-branch pushes (FR-013, FR-014).
  - **Permissions**: `contents: read` at the top level, with no job-level escalation. `pull_request` is used, never `pull_request_target`, so fork PRs get no secrets and a read-only token (FR-016).
  - **`lint` job** (ubuntu): Prettier check, ESLint, `tsc -b` type check, generated-contract freshness, and `dotnet format --verify-no-changes`.
  - **`build-test` job**, a matrix of `ubuntu-latest` and `windows-latest` with `fail-fast: false`:
    1. `npm ci` and `dotnet restore --locked-mode`.
    2. Build the contracts, extension, Webview and analyzer (`dotnet publish` into `dist/analyzer`).
    3. Run all seven harnesses. The VS Code harnesses run under `xvfb-run` on Linux.
    4. Package the VSIX, run `package:verify`, and upload the VSIX as an artifact.
  - **`ci-required` job**: the aggregator.
  - **Concurrency (FR-015b)**: `concurrency: { group: ci-${{ github.workflow }}-${{ github.event.pull_request.number || github.sha }}, cancel-in-progress: ${{ github.event_name == 'pull_request' }} }`. Superseded PR runs are cancelled, and runs on `main` (keyed by SHA) are never cancelled.
  - **No retries (FR-029a)**: Vitest `retry: 0`, Mocha `retries: 0` and no xUnit retry packages. A scripts-unit test asserts these settings.
  - **Actions**: every action is pinned to a full commit SHA with a version comment, and Dependabot keeps the pins current.
  - **Setup**: `setup-node` reads `.nvmrc` and caches npm. `setup-dotnet` reads `global.json`.
- **Rationale**: Satisfies FR-013 to FR-016 and clarification Q1 (both OSes, and either failing fails the check).
- **Alternatives considered**:
  - Running lint on both OSes: duplicated work, because formatting is OS-independent once `.gitattributes` normalises line endings.

## R11. CodeQL and Dependency Review

- **Decision**:
  - **CodeQL**: advanced setup (`codeql.yml`), not default setup.
    - Languages: `javascript-typescript` (build-mode none), `csharp` (build-mode none) and `actions`.
    - `codeql-config.yml` ignores `tests/fixtures/**`.
    - Triggers: PR to `main`, push to `main`, and a weekly schedule.
    - Permissions: `security-events: write`, `contents: read` and `actions: read`.
  - **Dependency Review**: `actions/dependency-review-action` on PRs to `main`, with these settings:
    - `fail-on-severity: high`, per clarification Q3.
    - `allow-licenses`: a permissive list compatible with Apache-2.0 (MIT, Apache-2.0, BSD-2-Clause, BSD-3-Clause, ISC, 0BSD, CC0-1.0, Unlicense, BlueOak-1.0.0, Python-2.0, CC-BY-4.0).
    - Exceptions go through `allow-dependencies-licenses` and must be documented.
- **Rationale**:
  - Build-mode none avoids building the fixtures and is fast.
  - Advanced setup gives stable check names.
  - The licence allow-list enforces the constitution's licence-compatibility rule automatically.
- **Alternatives considered**:
  - CodeQL default setup: it cannot ignore fixture paths, and it conflicts with the advanced workflow.
  - C# `build-mode: manual`: more accurate, but slower. Revisit when Roslyn code lands.

## R12. Dependabot

- **Decision**: `dependabot.yml` with:
  - Weekly update checks for `npm` (directory `/`), `nuget` (directory `/`) and `github-actions` (directory `/`).
  - `exclude-paths: ["tests/fixtures/**"]`.
  - Minor and patch updates grouped per ecosystem.
  - Alerts and automated security fixes enabled through the API by the provisioning script.
  - Secret scanning and push protection enabled, since they are free for public repositories.
- **Fixture policy**: Fixtures contain **no** `PackageReference` and no `package.json` dependencies (SDK-only projects). They therefore never produce dependency alerts or update noise.
- **Rationale**: Satisfies FR-010 and covers every ecosystem present.

## R13. Provisioning and verification scripts

- **Decision**: TypeScript scripts in `scripts/`, run directly by Node 24, which strips TypeScript types natively with no flag. The scripts' `tsconfig` sets `erasableSyntaxOnly: true`, because type stripping cannot handle enums or parameter properties. All calls to `gh` and `git` go through an injectable `CommandRunner`, so the logic can be unit-tested with a fake runner. `provision:github [--owner <login|org>] [--name OutboundLens] [--dry-run] [--enable-code-scanning-gate]` (the gate flag is described in R8):
  0. **Bootstrap** — `scripts/check-node.mjs` is plain JavaScript (ES2018 syntax, no imports beyond `node:process`). It checks that `process.versions.node` is 24 or later and otherwise exits 2 with "Node.js 24 LTS or later is required (found X). See docs/development.md." It runs before any `.ts` script, in `setup`, `provision:github` and `verify:github`.
  1. **Check prerequisites** — `git` is present; `gh` is present; `gh auth status` succeeds with the `repo` and `workflow` scopes; local branch `main` exists with at least one commit. Missing anything → exit 2 with the exact prerequisite.
  2. **Resolve the owner** — the default is `gh api user`. If an organisation is given, the user must be able to create repositories there.
  3. **Check the origin** — if `origin` exists and is not `github.com/<owner>/<name>`, stop and change nothing.
  4. **Check the remote**:
     - It does not exist → `gh repo create <owner>/<name> --public --source . --remote origin --push`.
     - It exists → it is related per FR-003: empty; behind or level; or ahead, checked by fetching when `origin` is already the intended repository. Unrelated or diverged → stop, without touching anything.
  5. **Push** only when the remote `main` is missing or empty. Otherwise skip and report.
  6. **Settings** — set `default_branch=main` and the Apache-2.0 licence metadata. Enable vulnerability alerts, automated security fixes, secret scanning, push protection and private vulnerability reporting. Disable the CodeQL default setup.
  7. **Ruleset** — create or update `main-protection` by name, as in R8.
  8. **Report** a summary of each step: created, updated, unchanged or skipped.

  `verify:github` reads the live settings and exits non-zero on any difference from [contracts/repository-governance.md](contracts/repository-governance.md).
- **Rationale**:
  - Satisfies FR-001 to FR-004 and the idempotency edge cases.
  - Runs cross-platform with no extra runtime.
  - Testable under Principle V, with the fake runner as the only mocked boundary.
- **Alternatives considered**:
  - PowerShell: cross-platform, but a second scripting language with weaker unit-testing tooling.
  - Terraform's GitHub provider: heavy, and it needs state management.

## R14. Structured logging and secret hygiene

- **Decision**:
  - **Host**: a `Logger` wrapping `vscode.window.createOutputChannel('OutboundLens', { log: true })`.
    - Entries are structured: event, fields and level.
    - A redactor masks values whose keys match `/(password|pwd|secret|token|key|connectionstring|sas|signature|credential)/i`, and masks URL userinfo and query strings.
    - Message payloads are never logged. Only metadata is logged: type, id, duration and outcome.
  - **Analyzer**: writes JSON-lines logs to stderr using the same field conventions. The host parses each line, redacts it, and forwards it. Lines that are not JSON are truncated to 512 characters and redacted.
- **Canary test**: Fixtures and tests embed the token `OUTBOUNDLENS_CANARY_SECRET_9f3c`. The integration and e2e harnesses capture all log output and assert that the canary is absent (SC-008).
- **Alternatives considered**: Microsoft.Extensions.Logging in the analyzer — an unneeded dependency for F0.

## R15. Language and tool configuration

- **TypeScript**: `strict`, `noUncheckedIndexedAccess` and `exactOptionalPropertyTypes`, with project references via `tsconfig.base.json` and `tsc -b`.
- **ESLint**: flat config with `typescript-eslint` (strict, type-checked), `eslint-plugin-react-hooks`, and a `no-restricted-syntax` ban on `dangerouslySetInnerHTML`, `eval` and `new Function`. Prettier handles formatting.
- **.NET**:
  - Root `Directory.Build.props` sets `Nullable=enable`, `TreatWarningsAsErrors=true`, `EnforceCodeStyleInBuild=true`, `AnalysisLevel=latest-recommended` and `RestorePackagesWithLockFile=true`.
  - Central Package Management lives in `Directory.Packages.props`.
  - `global.json` pins the .NET 10 SDK (`10.0.404`) with `rollForward: latestFeature`. Builds therefore always use a .NET 10 SDK (10.0.x), never a newer major version such as 11. Local development and CI use the same SDK major version, and `setup-dotnet` installs it from `global.json`.
  - Fixtures opt out through their own `Directory.*.props` files.
- **Line endings**: `.gitattributes` sets `* text=auto eol=lf`, with `*.cmd`/`*.bat` as CRLF.
- **VS Code engine**: `engines.vscode` is `^1.149.0`, the stable release at planning time, re-confirmed at F0 completion. `@types/vscode` is pinned exactly to the newest published typings, never newer than the engine minimum. At F0 completion that is 1.146.0, because typings for 1.147–1.149 were not published. `@vscode/test-electron` downloads `stable`.

## Open items

None. All unknowns in the Technical Context are resolved.
