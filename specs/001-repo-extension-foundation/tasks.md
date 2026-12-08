---

description: "Task list for Feature 0 — Repository and Extension Foundation"
---

# Tasks: Repository and Extension Foundation (Feature 0)

**Input**: Design documents from `specs/001-repo-extension-foundation/`

**Prerequisites**: [plan.md](plan.md), [spec.md](spec.md), [research.md](research.md), [data-model.md](data-model.md), [contracts/](contracts/), [quickstart.md](quickstart.md)

**Tests**: REQUIRED. Constitution Principle V and spec FR-029 mandate test-first development. Every test task MUST be written first and MUST fail before its implementation task begins.

**Organization**: Tasks are grouped by user story. Phases also follow the plan's delivery stages (plan.md §Delivery sequencing):

- **Stage A** — local work on `main`, before any remote exists (Phases 1–3).
- **Stage B** — live provisioning (end of Phase 3).
- **Stage C** — everything else, delivered through pull requests from `001-repo-extension-foundation` (Phases 4–8).

## Format: `[ID] [P?] [Story] Description`

- **[P]**: The task can run in parallel with others, because it touches different files and has no dependency on an incomplete task.
- **[Story]**: The user story the task belongs to (US1–US5 from spec.md).
- Paths are relative to the repository root. The layout follows plan.md §Project Structure.

---

## Phase 1: Setup (Shared Infrastructure) — Stage A, local `main`

**Purpose**: Repository hygiene and toolchain configuration that every later phase uses.

- [X] T001 Create the directory skeleton from plan.md §Project Structure, adding `.gitkeep` to each empty folder. Folders:
  - `.github/workflows/`, `.github/codeql/`
  - `.vscode/`, `docs/adr/`, `scripts/lib/`
  - `src/contracts/{schemas,examples/valid,examples/invalid,src}/`, `src/extension/src/`, `src/webview/src/`, `src/analyzer/src/`
  - `tests/{scripts-unit,extension-unit,extension-integration,extension-e2e,webview-unit,analyzer-unit,analyzer-integration,fixtures}/`
- [X] T002 [P] Create `.gitignore`:
  - Ignore `node_modules/`, `dist/`, `artifacts/`, `bin/`, `obj/`, `.vscode-test/`, `TestResults/` and `*.vsix`.
  - Keep `.vscode/launch.json`, `.vscode/tasks.json` and `.vscode/extensions.json` tracked.

  Also create `.gitattributes` with `* text=auto eol=lf`, and CRLF for `*.cmd` and `*.bat` (spec FR-018b, research R15).
- [X] T003 [P] Create `.editorconfig` with UTF-8, LF, final newline, 2-space indent for TS/JSON/YAML/MD and 4-space indent for C#, plus C# naming and style rules that `dotnet format` will enforce.
- [X] T004 [P] Add `LICENSE` (the full Apache-2.0 text, FR-005) and `README.md` (purpose, status "Feature 0 — foundation", licence, link to `docs/development.md` and `docs/repository-governance.md`).
- [X] T005 [P] Add `SECURITY.md`, which directs reporters to GitHub private vulnerability reporting and not to public issues (FR-005). Add `CONTRIBUTING.md`, covering: PR-only flow, no bypass, TDD, run `npm run check` and `npm test` before opening a PR, and the PR evidence list from engineering standards §5.
- [X] T006 Create the root `package.json` and run `npm install` to produce `package-lock.json` (research R1). The package.json needs:
  - `private: true`;
  - `workspaces: []`. Each workspace package is added to this list, and `npm install` is re-run to update the lockfile, in the task that creates its `package.json`: `src/contracts` in T047, `src/extension` in T063, and `src/webview` in T076. No workspace is declared before its manifest exists;
  - `engines.node` `>=24`;
  - devDependencies: `typescript`, `eslint`, `typescript-eslint`, `prettier`, `vitest`, `yaml`.

  Also add `.nvmrc` containing `24`.
- [X] T007 Create `docs/dependencies.md`, a dependency vetting register, with these columns: package, ecosystem, purpose and justification, licence, maintenance status (last release, maintainer activity), deprecation status, known advisories, and date reviewed. Fill in a row for every devDependency added in T006 before adopting it (constitution VI). Include an `actions` ecosystem section: one row per third-party GitHub Action used in `.github/workflows/*.yml`, recording its owner, licence, maintenance status, and the version of the pinned SHA.
- [X] T008 [P] Create `tsconfig.base.json` (`strict`, `noUncheckedIndexedAccess`, `exactOptionalPropertyTypes`, ES2022 target) and the solution-style root `tsconfig.json` with project references. Create `scripts/tsconfig.json` with `erasableSyntaxOnly`, `allowImportingTsExtensions` and `noEmit` (research R13, R15).
- [X] T009 [P] Set up linting and formatting (research R15):
  - `eslint.config.mjs`: a flat config with typescript-eslint strict-type-checked. `no-restricted-syntax` bans `dangerouslySetInnerHTML`, `eval` and `new Function`. `--max-warnings 0` goes in the lint script (FR-015a).
  - `.prettierrc.json`.
  - `.prettierignore`, ignoring `tests/fixtures/`, `dist/`, `artifacts/` and `package-lock.json`.
- [X] T010 [P] Create `vitest.config.ts` with three projects: `scripts-unit` (`tests/scripts-unit`), `extension-unit` (`tests/extension-unit`) and `webview-unit` (`tests/webview-unit`, jsdom). Set `retry: 0` (FR-029a). Add a first smoke test, `tests/scripts-unit/smoke.test.ts`.
- [X] T011 [P] Create the .NET configuration (research R15, FR-015a):
  - `global.json`: SDK `10.0.404`, `rollForward: latestFeature`.
  - Root `Directory.Build.props`: `Nullable=enable`, `TreatWarningsAsErrors=true`, `EnforceCodeStyleInBuild=true`, `AnalysisLevel=latest-recommended`, `RestorePackagesWithLockFile=true`.
  - `Directory.Packages.props`: `ManagePackageVersionsCentrally=true`.
  - `nuget.config`: clear the sources, then add nuget.org only.
- [X] T012 [P] Create `tests/fixtures/Directory.Build.props` and `tests/fixtures/Directory.Packages.props`, which stop the fixtures inheriting repository build settings and central package management (data-model.md §3).
- [X] T013 Add root scripts `format`, `format:check`, `lint` and `typecheck` to `package.json` (contracts/developer-commands.md). Run them and confirm that `npm run lint && npm run typecheck && npx vitest run --project scripts-unit` passes on the empty skeleton.
  - **Typecheck scope (U1)**: at Stage A, the root `tsconfig.json` references only `scripts/`, and typed ESLint uses only the scripts project. The reference to each workspace package (`src/contracts`, `src/extension`, `src/webview`, and the editor tests) is added in the same task that creates that package (T047, T063, T076, T068).
- [X] T014 Write `tests/scripts-unit/dependency-register.test.ts`. It asserts that every direct dependency and devDependency in each `package.json`, every `PackageVersion` in `Directory.Packages.props`, and every distinct `uses:` action (`owner/repo`, ignoring the `@sha` suffix) in `.github/workflows/*.yml` has a row in `docs/dependencies.md`, and that every row names a licence. It must pass against T007, and from then on it fails any PR that adds an unvetted package (constitution VI).

**Checkpoint**: The toolchain runs locally. Nothing has been committed yet.

---

## Phase 2: Foundational (Blocking Prerequisites) — Stage A, local `main`

**Purpose**: Shared script infrastructure, governance specification and verification. US1 needs these before live provisioning, because FR-004 requires verification to pass before anything else lands on `main`. US2 also uses them.

**⚠️ CRITICAL**: No user story work can begin until this phase is complete.

- [X] T015 [P] Write the failing tests in `tests/scripts-unit/command-runner.test.ts`:
  - The real runner spawns with `shell: false` and an argument array.
  - It captures stdout, stderr and the exit code.
  - A missing executable produces a typed `CommandNotFound` result.

  Also write `tests/scripts-unit/fakes/fake-runner.ts`, a scripted fake that records every call (research R13).
- [X] T016 Implement `scripts/lib/command-runner.ts`, with a `CommandRunner` interface and a real implementation using `node:child_process` spawn, so that T015 passes.
- [X] T017 [P] Write the failing tests in `tests/scripts-unit/git.test.ts`, using the fake runner, for: current branch, `main` has commits, origin URL (present or absent), `commitExists(sha)`, `isAncestor(a, b)`, remote `main` SHA via `git ls-remote`, and `fetchRemoteMain()`, which fetches `origin main` into `refs/remotes/origin/main` and leaves local branches untouched.
- [X] T018 Implement `scripts/lib/git.ts` so that T017 passes.
- [X] T019 [P] Write the failing tests in `tests/scripts-unit/governance-spec.test.ts`:
  - The ruleset payload deep-equals the JSON in contracts/repository-governance.md.
  - The expected settings match these data-model.md fields:
    - `RemoteRepository.visibility`, `RemoteRepository.defaultBranch`, `RemoteRepository.licence`, `RemoteRepository.securitySettings` and `RemoteRepository.rulesets`
    - `SecuritySettings.vulnerabilityAlerts`, `SecuritySettings.automatedSecurityFixes`, `SecuritySettings.secretScanning`, `SecuritySettings.secretScanningPushProtection`, `SecuritySettings.privateVulnerabilityReporting` and `SecuritySettings.codeScanningDefaultSetup`
    - `BranchRuleset.target`, `BranchRuleset.enforcement`, `BranchRuleset.bypass_actors` and `BranchRuleset.rules`
    - `RequiredCheck.name`
- [X] T020 Implement `scripts/lib/governance-spec.ts`, the single source of truth for governance, so that T019 passes. It implements these data-model.md fields:
  - `RemoteRepository.visibility`, `RemoteRepository.defaultBranch`, `RemoteRepository.licence`, `RemoteRepository.securitySettings` and `RemoteRepository.rulesets`
  - `SecuritySettings.vulnerabilityAlerts`, `SecuritySettings.automatedSecurityFixes`, `SecuritySettings.secretScanning`, `SecuritySettings.secretScanningPushProtection`, `SecuritySettings.privateVulnerabilityReporting` and `SecuritySettings.codeScanningDefaultSetup`
  - `BranchRuleset.target`, `BranchRuleset.enforcement`, `BranchRuleset.bypass_actors` and `BranchRuleset.rules`
  - `RequiredCheck.name` (`ci-required`, `codeql-required`, `dependency-review`)

  It exports two ruleset payloads:
  - **base**: every rule except `code_scanning`;
  - **gated**: base plus the `code_scanning` rule (research R8 two-phase ruleset).
- [X] T021 [P] Write the failing tests in `tests/scripts-unit/github-client.test.ts`, using the fake runner, covering:
  - `gh auth status`: parse the authenticated state and the token scopes (`repo` and `workflow` are required, FR-002).
  - `gh api user`, and org membership and create permission (FR-002, `RemoteRepository.owner`).
  - Repository exists or does not.
  - Reading and writing the repository settings, security settings, private vulnerability reporting, code-scanning default setup, and rulesets (list, create, update by name).
  - Resolving the GitHub Actions app ID.
  - Mapping API errors to typed failures.
- [X] T022 Implement `scripts/lib/github-client.ts`, a thin typed wrapper over `gh api`, so that T021 passes. It validates the owner as data-model.md `RemoteRepository.owner` defines it.
- [X] T023 [P] Write the failing tests in `tests/scripts-unit/check-prereqs.test.ts`. They cover each toolchain prerequisite from FR-019a (Git, Node 24, npm, .NET 10 SDK resolved through `global.json`, and xvfb on Linux). For each one, cover detection and the failure message naming the missing or unsupported tool. Also test `scripts/check-node.mjs`: given a fake version below 24, injected through an exported function, it exits 2 with "Node.js 24 LTS or later is required (found X). See docs/development.md."
- [X] T024 Implement `scripts/check-node.mjs` and `scripts/check-prereqs.ts`, and add `"setup": "node scripts/check-node.mjs && node scripts/check-prereqs.ts && npm ci && npm run setup:dotnet"` to `package.json`. `setup:dotnet` is a no-op until T054 adds the solution. T023 must pass.
  - `scripts/check-node.mjs` is plain JavaScript with no TypeScript syntax (research R13 bootstrap), so it can report an old Node version clearly instead of failing on a syntax error. It is also the first step of the `provision:github` and `verify:github` scripts.
- [X] T025 [P] Write the failing tests in `tests/scripts-unit/verify-github.test.ts`, using the fake runner. Required behaviour:
  - It prints one `PASS|FAIL <setting>: expected <x>, actual <y>` line per expected setting from T020.
  - It fails when `bypass_actors` is not empty.
  - It fails when a required check is not bound to the GitHub Actions app ID (FR-012a).
  - It exits 0 only when every line passes.
  - It makes **no** mutating API calls.
  - **Code-scanning gate (U4)**: when `main` has no completed CodeQL analysis and the `code_scanning` rule is absent, it prints `PENDING code_scanning gate` and still exits 0. When `main` has a completed analysis and the rule is absent, that line is `FAIL` and it exits 1. When the rule is present, the line is `PASS`.
- [X] T026 Implement `scripts/verify-github.ts` (with `--owner` and `--name`) and add the root script `"verify:github": "node scripts/check-node.mjs && node scripts/verify-github.ts"` (contracts/developer-commands.md). T025 must pass.

**Checkpoint**: The foundation is ready. Governance can be specified and verified locally against a fake GitHub.

---

## Phase 3: User Story 1 — Provision the governed remote repository (Priority: P1) 🎯 MVP

**Goal**: One command creates the public `OutboundLens` repository, sets `origin`, pushes the initial commit, sets `main` as the default branch, and applies the security settings and the `main` ruleset in the same run. Re-runs are idempotent, and unsafe targets are refused.

**Independent Test**:
- From a local repository with no remote, `npm run provision:github` produces a remote that passes `npm run verify:github`.
- A re-run reports every step as unchanged.
- An unauthenticated run, a wrong-origin run and an unrelated-repository run each stop with exit codes 2/3 and make no changes (quickstart.md §1).

### Tests for User Story 1 ⚠️ (write first, must fail)

- [X] T027 [P] [US1] Write the failing decision-table tests in `tests/scripts-unit/provision-plan.test.ts`, covering every transition in the data-model.md `RemoteRepository` provisioning-state diagram:
  - (a) No remote → create, push, default branch, security settings, then the ruleset, with the ruleset step **immediately after** the push (FR-004).
  - (b) Related remote with empty `main` → push and configure.
  - (c) Related remote with an equal or ancestor head → no push, and the settings and ruleset are reconciled.
  - (d) Unrelated remote, per the FR-003 related rule → abort with zero mutating calls.
  - (e) `origin` pointing elsewhere → abort.
  - (f) Resuming after each interruption point (FR-003, Edge Cases).
  - (g) `--dry-run` → zero mutating calls.
  - (h) Invalid `RemoteRepository.name` (data-model.md) → rejected.
  - (i) Initial provisioning applies the **base** ruleset, without `code_scanning` (research R8).
  - (j) `--enable-code-scanning-gate` when `main` has no completed CodeQL analysis → refused with zero mutating calls.
  - (k) `--enable-code-scanning-gate` when `main` has a completed analysis → the ruleset is updated to the **gated** payload. A re-run reports it unchanged.
  - (l) `origin` is the intended repository and the remote `main` is **ahead** of local `main` → related. Fetch, then no push; the settings and ruleset are reconciled. This covers a re-run after merged PRs.
  - (m) `origin` is the intended repository, but the histories have diverged (neither head is an ancestor of the other) → abort with exit 3, with zero mutating calls.
  - (n) The fetch fails (network or authentication) → exit 1, naming the failure, with zero mutating calls.
- [X] T028 [P] [US1] Write the failing CLI tests in `tests/scripts-unit/provision-github.test.ts`:
  - Exit codes 0, 1, 2 and 3 per contracts/developer-commands.md.
  - Missing `gh`, an unauthenticated session, or missing `repo`/`workflow` scopes → exit 2, naming the prerequisite (FR-002).
  - An owner org without create permission → exit 2.
  - Local `main` missing or without commits → exit 2.
  - A platform rejection of any control → non-zero, naming the control (Edge Cases).
  - A step summary line per step: created, updated, unchanged or skipped.

### Implementation for User Story 1

- [X] T029 [US1] Implement `scripts/lib/provision-plan.ts`, a pure function. It takes the detected state (local branch, origin, remote existence, remote `main` SHA, ancestry, current settings and rulesets) and returns an ordered list of steps. It applies the three-case FR-003 related rule and the data-model.md `RemoteRepository` state machine. `git fetch` runs only when `origin` already points to the intended repository. It validates data-model.md `RemoteRepository.name` before planning any API call. T027 must pass.
- [X] T030 [US1] Implement `scripts/provision-github.ts` and make T028 pass. It:
  1. Parses `--owner`, `--name` (default `OutboundLens`), `--dry-run` and `--enable-code-scanning-gate`.
  2. Detects the current state through `scripts/lib/git.ts` and `scripts/lib/github-client.ts`.
  3. Runs the steps from `provision-plan`:
     - `gh repo create <owner>/<name> --public --source . --remote origin --push`;
     - PATCH `default_branch=main`;
     - enable vulnerability alerts, automated security fixes, secret scanning, push protection and private vulnerability reporting;
     - set the CodeQL default setup to `not-configured`;
     - create or update the `main-protection` ruleset from `scripts/lib/governance-spec.ts`: the **base** payload on initial provisioning, or the **gated** payload when `--enable-code-scanning-gate` is given and its precondition holds.
  4. Prints the step summary.
- [X] T031 [US1] Add the root script `"provision:github": "node scripts/check-node.mjs && node scripts/provision-github.ts"` to `package.json`. Create `docs/repository-governance.md` with a "Provisioning" section covering: prerequisites (`gh` scopes `repo` and `workflow`), the owner rule (FR-002), the related and unrelated rule (FR-003), exit codes, and that re-running is safe.
- [X] T032 [US1] Stage A commit:
  1. Run `npm run format:check && npm run lint && npm run typecheck && npx vitest run --project scripts-unit`; it must be all green.
  2. Review the staged diff and confirm there are no secrets and no real hostnames (FR-005a).
  3. Make the initial commit on `main` with `.specify/`, `specs/`, `docs/` and all Phase 1–3 files.
- [X] T033 [US1] Stage B, live provisioning (quickstart.md §1):
  1. Run `npm run provision:github -- --dry-run`, then run it for real.
  2. Run `npm run verify:github`. Every line must pass, except `PENDING code_scanning gate`, which is expected until T046.
  3. Re-run provisioning and confirm every step reports unchanged or skipped (SC-002).
  4. Save the outputs to `specs/001-repo-extension-foundation/evidence/provisioning.md`, redacting the owner name if required.

**Checkpoint**: The governed public repository exists, protected `main` holds only the initial commit, and verification passes (SC-001, SC-002). All later work arrives through PRs.

---

## Phase 4: User Story 2 — Protect `main` with enforced quality and security gates (Priority: P1)

**Goal**: The security workflows (CodeQL, Dependency Review), Dependabot and the documented review policy are in place, and the ruleset is shown to block direct pushes, force pushes and deletion, with no bypass even for the owner.

**Independent Test**: Run quickstart.md §2 checks G1–G3, G5 and G7 against the live repository, and confirm that `npm run verify:github` passes.

### Tests for User Story 2 ⚠️

- [X] T034 [US2] Create the branch `001-repo-extension-foundation` from `main`. All Stage C work happens here, or on short-lived branches cut from it for each PR.
- [X] T035 [P] [US2] Write the failing policy tests in `tests/scripts-unit/workflow-policy.test.ts`. They parse every `.github/workflows/*.yml` with `yaml` and assert, per data-model.md `Workflow.triggers`, `Workflow.permissions`, `Workflow.actions` and `Workflow.paths filters`, and FR-016:
  - Every `uses:` is pinned to a 40-character SHA followed by a `# vX.Y.Z` comment.
  - There are no `paths` or `paths-ignore` filters.
  - There is no `pull_request_target`.
  - There are no `secrets.` references.
  - Permissions are least-privilege.
  - No workflow requests `pull-requests: write` (FR-016, analysis I1 option A).
  - The CodeQL triggers are pull_request→main, push→main, schedule and workflow_dispatch (FR-009).
  - The Dependency Review trigger is pull_request→main only.
  - The jobs named `codeql-required` and `dependency-review` exist (data-model.md `RequiredCheck.name`).
- [X] T036 [P] [US2] Write the failing tests in `tests/scripts-unit/dependency-policy.test.ts`:
  - `dependency-review.yml` sets `fail-on-severity: high` (FR-011).
  - It sets an `allow-licenses` list equal to research R11.
  - `.github/dependabot.yml` lists `npm`, `nuget` and `github-actions`, weekly, with `exclude-paths: ["tests/fixtures/**"]` on npm and nuget, and minor/patch groups (FR-010, research R12).

### Implementation for User Story 2

- [X] T037 [P] [US2] Create `.github/workflows/codeql.yml` and `.github/codeql/codeql-config.yml` (research R11):
  - Languages: `javascript-typescript`, `csharp` and `actions`, all with build-mode none.
  - `paths-ignore: tests/fixtures/**`.
  - Permissions: `contents: read`, `security-events: write` and `actions: read`.
  - The final `codeql-required` aggregator job has `needs: analyze` and `if: always()`, and fails unless every leg succeeded.
  - All actions are SHA-pinned.

  This implements data-model.md `Workflow.triggers`, `Workflow.permissions`, `Workflow.actions` and `Workflow.paths filters`, and the job name implements `RequiredCheck.name` (`codeql-required`). T035 must pass for this file. Add each action used to `docs/dependencies.md` before adoption (constitution VI).
- [X] T038 [P] [US2] Create `.github/workflows/dependency-review.yml`:
  - Job `dependency-review`, using `actions/dependency-review-action`, SHA-pinned.
  - `fail-on-severity: high`, and the R11 `allow-licenses` list.
  - No PR comment: results appear in the check and the job summary only.
  - Permissions: `contents: read` only (FR-016, analysis I1 option A).

  This implements data-model.md `Workflow.triggers`, `Workflow.permissions`, `Workflow.actions` and `Workflow.paths filters`, and the job name implements `RequiredCheck.name` (`dependency-review`). T035 and T036 must pass. Add each action used to `docs/dependencies.md` before adoption (constitution VI).
- [X] T039 [P] [US2] Create `.github/dependabot.yml` per contracts/repository-governance.md §Dependabot. T036 must pass.
- [X] T040 [US2] Complete `docs/repository-governance.md` with the FR-012 policy:
  - PR-only flow, zero approvals, no administrator or owner bypass.
  - Fixing a broken required check through a PR.
  - The handling of Dependabot PRs (FR-010a).
  - The three stable check names.
  - The FR-012b rule for renaming a check.
  - The dependency-review severity threshold, the licence allow-list and the exception process.
  - The CodeQL blocking-finding definition (FR-009).
- [X] T041 [US2] Run the live negative checks from quickstart.md §2 and record the outcomes and links in `specs/001-repo-extension-foundation/evidence/governance-gates.md` (US2-AS1, SC-003, CHK036):
  - G1: direct push.
  - G2: force-push.
  - G3: delete `main`.
  - G7: all of these as the owner.
  - G5: a throwaway PR adding a dependency with a known high-severity vulnerability, which must fail `dependency-review`. Cut the throwaway branch from `001-repo-extension-foundation` so that it contains the Dependency Review workflow. Close the PR without merging and delete the branch afterwards.

  > **Result (2026-12-08, run after Phase 8):** All the probes were rejected as required, and `main` never changed. They ran from the owner's admin account, which covers G7, and `--admin` merges were refused. G3's rejection came from GitHub's built-in default-branch guard. G5 found a defect: dependency review checked runtime dependencies only (the action's default), and almost every package here is a devDependency. PR #11 fixed it with `fail-on-scopes: runtime, development, unknown` and a policy test, and G5 then failed as required. The throwaway branches were cut from `main` (PRs #9 and #10), because the Dependency Review workflow is on `main` now. Details are in `evidence/governance-gates.md`.

**Checkpoint**: The security gates are configured. Merging is still impossible until `ci-required` exists (US3), so US2 and US3 ship together in PR #1.

---

## Phase 5: User Story 3 — Automated CI on the right triggers (Priority: P1)

**Goal**: `ci.yml` runs lint, then build and all harnesses on Linux and Windows, on PRs to `main`, pushes to `main` and manual dispatch. It ends in the stable `ci-required` gate.

**Independent Test**: Open PR #1 and confirm that CI runs on both OSes. Merge it and confirm that CI runs on `main`. Push to a feature branch with no PR and confirm that no CI run appears. Dispatch CI manually on a feature branch. Each step follows quickstart.md §2 G4, G6, G8 and G9.

### Tests for User Story 3 ⚠️

- [X] T042 [P] [US3] Extend `tests/scripts-unit/workflow-policy.test.ts` with failing assertions for `ci.yml`, per data-model.md `Workflow.triggers` and `RequiredCheck.name`, research R10, and FR-013 to FR-015b:
  - The triggers are exactly `pull_request` (branches: main), `push` (branches: main) and `workflow_dispatch`.
  - The concurrency group cancels in-progress runs only for `pull_request` (FR-015b).
  - `build-test` has a matrix of `ubuntu-latest` and `windows-latest` with `fail-fast: false`.
  - `setup-node` uses `node-version-file: .nvmrc`, and `setup-dotnet` uses `global-json-file: global.json`.
  - The Linux VS Code harnesses run under `xvfb-run -a`.
  - The VSIX is uploaded as an artifact.
  - `ci-required` needs `[lint, build-test]` with `if: always()`.
  - Top-level permissions are `contents: read`.
- [X] T043 [P] [US3] Write the failing test `tests/scripts-unit/test-config-policy.test.ts`:
  - `vitest.config.ts` has `retry: 0`.
  - `.vscode-test.mjs` (once it exists) sets Mocha `retries: 0`.
  - No xUnit retry package is referenced in `Directory.Packages.props` (FR-029a).
  - **Skip guard**: the test `no "not yet present" skips remain` scans the root `package.json` scripts and `scripts/*.ts` for the skip marker written by T044. It is marked `it.fails` (expected to fail) while skips legitimately exist, and T094 changes it to a normal `it`.

### Implementation for User Story 3

- [X] T044 [US3] Add aggregate root scripts to `package.json`: `build`, `check` (`format:check` + `lint` + `typecheck` + `contracts:check`), `test` (runs every `test:*` harness script in sequence), `package` and `package:verify` (contracts/developer-commands.md). Rules:
  - A component that does not exist yet is skipped by its aggregate step, with an explicit "not yet present" log line.
  - US4 and US5 replace each skip with the real step.
  - `test:scripts-unit` runs for real from now on.
- [X] T045 [US3] Create `.github/workflows/ci.yml` (research R10) and make T042 pass. It contains:
  - A `lint` job (ubuntu): `npm ci`, `npm run check` and `dotnet format --verify-no-changes`. The dotnet step is skipped until the solution exists.
  - A `build-test` matrix: `npm ci`, `npm run setup:dotnet`, `npm run build`, `npm test` (wrapped in `xvfb-run -a` on Linux), `npm run package`, `npm run package:verify`, and an artifact upload.
  - The `ci-required` aggregator.
  - Concurrency, permissions and SHA pins as tested.

  This implements data-model.md `Workflow.triggers`, `Workflow.permissions`, `Workflow.actions` and `Workflow.paths filters`, and the aggregator implements `RequiredCheck.name` (`ci-required`). Add each action used to `docs/dependencies.md` before adoption (constitution VI).
- [X] T046 [US3] Push the branch and open **PR #1, "F0: security gates and CI"** (US2 and US3), then:
  1. Confirm that `ci-required` passes, with its `build-test` legs green on both Linux and Windows, and that `codeql-required` and `dependency-review` pass.
  2. Run quickstart.md §2: G4 (a throwaway PR with a failing test is blocked), G6 (merge with zero approvals), G8 (a feature-branch push with no PR triggers no CI) and G9 (manual dispatch on a feature branch).
  3. Merge PR #1 and confirm that CI runs on the `main` push.
  4. Once the CodeQL analysis on `main` completes, run `git switch main && git pull --ff-only` (recommended; provisioning no longer requires it), then run `npm run provision:github -- --enable-code-scanning-gate`, then `npm run verify:github`. Every line must now pass, including `code_scanning gate` (FR-009, research R8).
  5. Append the evidence to `specs/001-repo-extension-foundation/evidence/governance-gates.md` (SC-003, SC-004).

**Checkpoint**: Governance is fully enforced end to end. Every later PR is gated.

---

## Phase 6: User Story 4 — Runnable walking skeleton across all component boundaries (Priority: P2)

**Goal**: The `OutboundLens: Open` command opens the React Webview. It performs a validated host↔Webview ping/pong and a validated analyzer `health` round-trip over NDJSON stdin/stdout, which returns `placeholder: true`. All failure modes produce diagnostics. There is no business functionality.

**Independent Test**: In the Extension Development Host, run quickstart.md §4. In CI, the extension-integration, extension-e2e, analyzer-unit, analyzer-integration, extension-unit and webview-unit harnesses all pass on Linux and Windows (quickstart.md §5).

### Contracts — tests first ⚠️

- [X] T047 [US4] Create the `src/contracts/` workspace package (`package.json` named `@outboundlens/contracts`, `tsconfig.json`), and add devDependencies `ajv`, `ajv-formats` and `json-schema-to-typescript`. Create `scripts/generate-contracts.ts`, which compiles `src/contracts/schemas/*.schema.json` into:
  - generated TS types at `src/contracts/src/generated/types.ts`;
  - Ajv **standalone** validators at `src/contracts/src/generated/validators.js`, with no `new Function` at runtime (research R2).

  Add the root scripts `contracts:generate` and `contracts:check`. The check script regenerates the output into a temporary folder and fails on any difference. Add `src/contracts` to the root `workspaces` and re-run `npm install` to update `package-lock.json`. Add `src/contracts` to the root `tsconfig.json` references. Add each new package to `docs/dependencies.md` before adoption (constitution VI).
- [X] T048 [P] [US4] Write the failing tests in `tests/extension-unit/contracts.test.ts`:
  - Every file in `src/contracts/examples/valid/` passes its schema, and every file in `examples/invalid/` fails.
  - A scan of every schema finds none of the forbidden property names (`callers`, `callees`, `callGraph`, `executionPath`, `reachable`, `runtime*`; contracts/domain-records.md rule 2).
  - Every object schema has `additionalProperties: false`.
  - Every `$id` matches `urn:outboundlens:schema:<name>:v1`.
- [X] T049 [P] [US4] Write the conformance examples in `src/contracts/examples/valid/` and `src/contracts/examples/invalid/`.
  - From contracts/analyzer-protocol.md: a health request, a success response, one example of each error code, an oversize marker case and a missing-id case.
  - From contracts/webview-messages.md: every allow-listed type, an unknown type, and a bad nonce.
  - From contracts/domain-records.md: the valid and invalid lists, including an `ambiguous` application, a `shared` attribution, `attributed` without `applicationId`, an absolute path, a `..` segment, a backslash, an unknown category, an extra property and an unmasked `maskedValue`.

### Contracts — implementation

- [X] T050 [P] [US4] Write `src/contracts/schemas/analyzer-request.schema.json` and `analyzer-response.schema.json` (contracts/analyzer-protocol.md), implementing these data-model.md fields:
  - `AnalyzerRequest.protocolVersion`, `AnalyzerRequest.id`, `AnalyzerRequest.method` and `AnalyzerRequest.params`
  - `AnalyzerResponse.protocolVersion`, `AnalyzerResponse.id`, and the exactly-one-of `result`/`error` rule. Narrowing: `AnalyzerResponse.id` may be `null` only together with `error`; a `result` always carries the request's UUID.
  - `AnalyzerError.code`, `AnalyzerError.message` and `AnalyzerError.data`
  - `HealthResult.status`, `HealthResult.placeholder`, `HealthResult.analyzerVersion`, `HealthResult.runtimeVersion`, `HealthResult.supportedProtocolVersions` and `HealthResult.capabilities`
- [X] T051 [P] [US4] Write `src/contracts/schemas/webview-message.schema.json`, a discriminated union on `type` per the contracts/webview-messages.md allow-list, implementing data-model.md `WebviewMessage.protocolVersion`, `WebviewMessage.type`, `WebviewMessage.requestId` and `WebviewMessage.payload`. Narrowing: `host/ping`'s `nonce` must be base64url, 16–64 characters.
- [X] T052 [P] [US4] Write `src/contracts/schemas/diagnostic.schema.json`, implementing data-model.md `Diagnostic.code`, `Diagnostic.severity`, `Diagnostic.message`, `Diagnostic.source` and `Diagnostic.location`. Add the domain-record schemas:
  - `application.schema.json`: `Application.id`, `Application.name`, `Application.kind`, `Application.projectPath`, `Application.classification` and `Application.evidence`.
  - `external-dependency.schema.json`: `ExternalDependency.id`, `ExternalDependency.displayName`, `ExternalDependency.category`, `ExternalDependency.provider`, `ExternalDependency.identity` and `ExternalDependency.evidence`.
  - `attribution.schema.json`: `Attribution.applicationId`, `Attribution.dependencyId`, `Attribution.status`, `Attribution.confidence` and `Attribution.evidence`, with an `if`/`then` rule per contracts/domain-records.md rule 5.
  - `source-evidence.schema.json`: `SourceEvidence.kind`, `SourceEvidence.location`, `SourceEvidence.configKeyPath`, `SourceEvidence.symbolOrPattern`, `SourceEvidence.containingType`, `SourceEvidence.containingMember`, `SourceEvidence.maskedValue` and `SourceEvidence.environmentVariableRef`.
  - `source-location.schema.json`: `SourceLocation.filePath` (path rule from FR-021a), `SourceLocation.line`, `SourceLocation.column`, `SourceLocation.endLine` and `SourceLocation.endColumn`.
  - `category.schema.json`: `Category`.
  - `confidence.schema.json`: `Confidence`.
- [X] T053 [US4] Run `npm run contracts:generate`. Export the types and validators from `src/contracts/src/index.ts`, commit the generated output, and confirm that T048 passes and `npm run contracts:check` is clean.

### Analyzer — tests first ⚠️

- [X] T054 [US4] Create `src/analyzer/OutboundLens.Analyzer.slnx` with four projects:
  - `src/analyzer/src/OutboundLens.Analyzer/OutboundLens.Analyzer.csproj`: an exe targeting `net10.0`, `RollForward=Major`, `InvariantGlobalization=true`.
  - `src/analyzer/src/OutboundLens.Analyzer.Core/OutboundLens.Analyzer.Core.csproj`: a class library with no I/O.
  - `tests/analyzer-unit/OutboundLens.Analyzer.UnitTests/OutboundLens.Analyzer.UnitTests.csproj`
  - `tests/analyzer-integration/OutboundLens.Analyzer.IntegrationTests/OutboundLens.Analyzer.IntegrationTests.csproj`

  Both test projects use xUnit v3, with `JsonSchema.Net` in the test projects only. Package versions go in `Directory.Packages.props`. Generate the `packages.lock.json` files. Replace the `setup:dotnet` no-op with `dotnet restore src/analyzer/OutboundLens.Analyzer.slnx --locked-mode` (FR-018a). Do **not** reference any `Microsoft.CodeAnalysis*` package (FR-032). Add each new NuGet package to `docs/dependencies.md` before adoption (constitution VI).
  > **Deviation (2026-12-08, user decision):** JsonSchema.Net is not used. Since 9.0.0 its NuGet binaries ship under the Open Source Maintenance Fee EULA rather than MIT. The C# tests instead validate against the schemas through `scripts/validate-contract.ts`, which runs the same generated Ajv validators as the TypeScript side (`tests/analyzer-shared/ContractOracle.cs`). xUnit v3 runs on Microsoft.Testing.Platform (`global.json` `test.runner`), so neither Microsoft.NET.Test.Sdk nor xunit.runner.visualstudio is needed; `xunit.v3` is the only NuGet dependency.
- [X] T055 [P] [US4] Write the failing tests in `tests/analyzer-unit/OutboundLens.Analyzer.UnitTests/RequestDispatcherTests.cs`, using data-model.md `AnalyzerError.code` values:
  - `health` returns `HealthResult.placeholder == true`.
  - An unknown method → `method_not_found`.
  - Protocol major version 2 → `unsupported_protocol_version`, with `supportedVersions`.
  - Malformed JSON → `parse_error`, with `id` null.
  - An extra property → `invalid_request`.
  - A line over 1 MiB → `invalid_request`.
  - The `message` never echoes the input.
- [X] T056 [P] [US4] Write the failing tests in `tests/analyzer-unit/OutboundLens.Analyzer.UnitTests/ContractExamplesTests.cs`. They load `src/contracts/examples/{valid,invalid}/analyzer-*.json` and assert two things:
  - The C# models accept the valid examples and reject the invalid ones.
  - Serialised C# responses validate against `src/contracts/schemas/analyzer-response.schema.json` using JsonSchema.Net.
- [X] T057 [P] [US4] Write the failing test `tests/analyzer-integration/OutboundLens.Analyzer.IntegrationTests/AnalyzerProcessTests.cs`. It must fail until T058–T060 and T061 exist. It spawns the published `OutboundLens.Analyzer.dll` through `dotnet` and checks:
  - Every valid and invalid request example gets a schema-valid response.
  - stdout contains only protocol lines.
  - stderr lines are JSON.
  - The exit code is 0.
  - The planted canary `OUTBOUNDLENS_CANARY_SECRET_9f3c` never appears in stdout or stderr (SC-008).

### Analyzer — implementation

- [X] T058 [US4] Implement the protocol models in `src/analyzer/src/OutboundLens.Analyzer.Core/Protocol/` (`AnalyzerRequest.cs`, `AnalyzerResponse.cs`, `AnalyzerError.cs`, `HealthResult.cs` and `ProtocolJsonContext.cs`). They use System.Text.Json source generation with `UnmappedMemberHandling.Disallow` and required members, matching data-model.md `AnalyzerRequest.*`, `AnalyzerResponse.*`, `AnalyzerError.*` and `HealthResult.*`.
- [X] T059 [US4] Implement `src/analyzer/src/OutboundLens.Analyzer.Core/RequestDispatcher.cs` and `Handlers/HealthHandler.cs`, with the version negotiation from research R4. T055 and T056 must pass.
- [X] T060 [US4] Implement `src/analyzer/src/OutboundLens.Analyzer/Program.cs` and `StderrJsonLogger.cs`:
  - Read UTF-8 lines from stdin, with the 1 MiB limit.
  - Write responses to stdout only.
  - Write JSON-lines logs (`ts`, `level`, `event`, `fields`) to stderr, with no payloads and no environment-variable reads (FR-023a).
  - Exit 0 when stdin closes.
  - An unhandled exception → `internal_error`, with the stack trace written only to stderr.
- [X] T061 [US4] Add a build step that runs `dotnet publish src/analyzer/src/OutboundLens.Analyzer -c Release -o src/extension/dist/analyzer` into `npm run build`. Add the root scripts `test:analyzer-unit` and `test:analyzer-integration`, the latter depending on the build. Remove the analyzer skips from the T044 aggregates, and enable `dotnet format --verify-no-changes` in `ci.yml` (T045).

### Extension host — tests first ⚠️

- [X] T062 [P] [US4] Write the failing test `tests/scripts-unit/manifest-policy.test.ts`. It asserts that:
  - In `src/extension/package.json`:
    - the `outboundLens.dotnetPath` setting has `"scope": "machine"` (FR-023b);
    - `capabilities.untrustedWorkspaces.supported === false` and `capabilities.virtualWorkspaces === false` (FR-023c);
    - `engines.vscode` and `@types/vscode` share the same minor version (FR-027a).
  - Root `Directory.Build.props` sets `TreatWarningsAsErrors=true`, and the root `lint` script contains `--max-warnings 0` (FR-015a).
- [X] T063 [US4] Create the `src/extension/package.json` VSIX manifest. T062 must pass. The manifest contains:
  - `name: outboundlens`, `publisher`, `license: Apache-2.0`, `repository`.
  - `engines.vscode: ^1.149.0`, with `@types/vscode` pinned to the same minor (FR-027a).
  - `main: ./dist/extension.js`.
  - The command `outboundLens.open`, titled "OutboundLens: Open".
  - The setting `outboundLens.dotnetPath` with `"scope": "machine"` (FR-023b).
  - `capabilities.untrustedWorkspaces.supported: false` and `virtualWorkspaces: false` (FR-023c).

  Add `src/extension` to the root `workspaces` and re-run `npm install` to update `package-lock.json`. Also create `src/extension/tsconfig.json` (and add it to the root `tsconfig.json` references), `src/extension/esbuild.mjs` (CJS bundle, `vscode` external) and `src/extension/.vscodeignore`. Add each new package to `docs/dependencies.md` before adoption (constitution VI).
  > **Deviation (2026-12-08):** `@types/vscode` is published only up to 1.146.0, so it cannot share the 1.149 minor with `engines.vscode`. It is pinned exactly at 1.146.0, and the manifest test (T062) asserts the typings are never newer than the engine minimum, which is the safe direction.
- [X] T064 [P] [US4] Write the failing tests in `tests/extension-unit/redactor.test.ts`, covering every sensitive-value class in FR-025: credential-named keys, URL user-info and query strings, connection strings, environment-variable values, raw config. Include the canary. Also assert that logging a rejected message records only the type (truncated to 64 characters) and a reason.
- [X] T065 [P] [US4] Write the failing tests in `tests/extension-unit/ndjson.test.ts` (split chunks, several messages in one chunk, CRLF tolerance, a 1 MiB overflow → `analyzer.malformed_output`) and `tests/extension-unit/analyzer-environment.test.ts`:
  - The child environment equals the research R3 allow-list.
  - A planted `OUTBOUNDLENS_CANARY_SECRET_9f3c` variable is excluded.
  - The telemetry opt-out variables are set (FR-023a).
- [X] T066 [P] [US4] Write the failing tests in `tests/extension-unit/analyzer-client.test.ts` and `tests/extension-unit/runtime-locator.test.ts`, using a fake child process.
  - Each analyzer-protocol failure maps to its data-model.md `Diagnostic.code`: `analyzer.runtime_not_found`, `analyzer.start_failed`, `analyzer.exit_nonzero`, `analyzer.timeout` (15 s, kills the process tree), `analyzer.malformed_output` (non-JSON, schema failure, id mismatch) and `analyzer.protocol_mismatch`.
  - Success returns `HealthResult`.
  - The runtime locator prefers the machine-scoped setting, then `PATH`.
  - A runtime older than 10 → `analyzer.runtime_not_found`.
- [X] T067 [P] [US4] Write the failing tests in `tests/extension-unit/csp.test.ts` and `tests/extension-unit/message-router.test.ts`:
  - The CSP contains exactly the FR-024 minimum directives (`default-src 'none'`, nonce-only scripts, no `unsafe-eval` or `unsafe-inline` scripts, no `connect-src`).
  - Every render gets a fresh nonce from `crypto.randomBytes`.
  - The router accepts only the Webview→Host allow-list types.
  - The router rejects invalid messages with `webview.message_rejected` and never echoes or logs the payload.

### Extension integration and e2e — tests first ⚠️

- [X] T068 [US4] Create `.vscode-test.mjs` with labels `extension-integration` (`tests/extension-integration/**/*.test.ts`) and `extension-e2e` (`tests/extension-e2e/**/*.test.ts`):
  - `version: 'stable'` and `extensionDevelopmentPath: src/extension`.
  - Mocha `retries: 0` and a timeout of 60 s.

  Add `tests/tsconfig.json` for the editor tests (and add it to the root `tsconfig.json` references), and the root scripts `test:extension-integration` and `test:extension-e2e`. T043 must now pass. Add `@vscode/test-cli`, `@vscode/test-electron` and `mocha` to `docs/dependencies.md` before adoption (constitution VI).
  > **Deviation (2026-12-08):** The extension host loads `vscode` only through `require()`, so `tests/build-editor-tests.mjs` bundles the `.test.ts` suites to CommonJS under `out/editor-tests/`, and the `.vscode-test.mjs` labels point there. Mocha is pinned to the 11.x line used by `@vscode/test-cli`. A root `overrides` entry lifts `serialize-javascript` to 7.1.5 to clear its high advisory.
- [X] T069 [P] [US4] Write the failing tests `tests/extension-integration/activation.test.ts`, `tests/extension-integration/analyzer-roundtrip.test.ts` and `tests/extension-integration/runtime-not-found.test.ts`. They must fail until the extension-host implementation (T071–T074) exists. They check:
  - The extension activates on `outboundLens.open`.
  - A real analyzer round-trip returns a schema-valid `HealthResult` with `placeholder: true` in under 3 s (SC-011).
  - A non-existent `outboundLens.dotnetPath` in the global settings produces `analyzer.runtime_not_found`, and the extension stays active.
- [X] T070 [P] [US4] Write the failing test `tests/extension-e2e/walking-skeleton.test.ts`. It must fail until the extension host and the Webview (T071–T076) exist. It checks:
  - Activation time is under 500 ms (SC-011), measured from `executeCommand('outboundLens.open')` until `activate()` resolves.
  - The flow `outboundLens.open` → `whenPanelReady()` → `pingWebview()` succeeds, with a validated round-trip (FR-028).
  - Requesting analyzer health makes `lastAnalyzerHealth().state === 'ok'` with `placeholder: true`.
  - `injectRawWebviewMessage` with an unknown type is rejected.
  - The captured OutboundLens log output contains no `OUTBOUNDLENS_CANARY_SECRET_9f3c` (SC-008).

  > **Deviation (2026-12-08, found in T092):** The `main` push run after the PR #4 merge failed on Windows with an activation time of 826 ms. Earlier Windows runs measured 21–30 ms. The window from `executeCommand` also includes the editor queueing the activation behind its built-in extensions at startup, so it isn't a stable measure, and tests are never retried (FR-029a). SC-011 is now measured as VS Code defines activation time: from the bundle's first statement (an esbuild banner) until `activate()` returns. The value is exposed as `activationMs()` on the test API and logged with `extension.activated`. The time from the command is still logged but not asserted.

### Extension host — implementation

- [X] T071 [US4] Implement `src/extension/src/logging/redactor.ts` and `src/extension/src/logging/logger.ts`, a structured logger over `vscode.window.createOutputChannel('OutboundLens', { log: true })` that records metadata only (FR-025, research R14). T064 must pass.
- [X] T072 [US4] Implement `src/extension/src/analyzer/ndjson.ts`, `environment.ts`, `runtime-locator.ts` and `analyzer-client.ts`:
  - Spawn with `shell: false`, the allow-listed environment and a 15 s timeout with a process-tree kill.
  - Validate responses with the `@outboundlens/contracts` validators.
  - Forward stderr logs through the redactor.

  T065 and T066 must pass.
- [X] T073 [US4] Implement `src/extension/src/panel/csp.ts`, `message-router.ts` and `panel.ts`:
  - The Webview panel has `localResourceRoots` set to `dist/webview` only, and `enableScripts`.
  - The HTML carries the per-render nonce.
  - The panel sends `host/ping` after `webview/ready`, validates `webview/pong` by nonce and `requestId`, and handles `webview/requestAnalyzerHealth` → `host/analyzerHealth`.

  T067 must pass.
- [X] T074 [US4] Implement `src/extension/src/extension.ts`. `activate()` registers `outboundLens.open` and returns the `OutboundLensTestApi` from contracts/webview-messages.md §Test hooks (`whenPanelReady`, `pingWebview`, `lastAnalyzerHealth`, `injectRawWebviewMessage`). Add the extension build to `npm run build`.

### Webview — tests first, then implementation

  > **Additions (2026-12-08):** `injectRawWebviewMessage` returns the route outcome, and the test API adds `logOutput()` for the SC-008 canary check (contracts/webview-messages.md updated). Any analyzer error response to a host request maps to `analyzer.protocol_mismatch`, because the host sends only requests it considers valid.
- [X] T075 [P] [US4] Write the failing tests in `tests/webview-unit/bridge.test.ts` and `tests/webview-unit/App.test.tsx` (React Testing Library, jsdom):
  - `webview/ready` is sent on mount.
  - The app answers `host/ping` with a matching `webview/pong`.
  - It drops invalid or unknown host messages.
  - It renders "Analyzer connected (placeholder) v…" and the diagnostic text as plain text.
  - The status region has `aria-live="polite"`.
  - The "Check analyzer" button is keyboard-operable.
- [X] T076 [US4] Create the `src/webview/` workspace package (`package.json` named `@outboundlens/webview` with React 19, `tsconfig.json`, and `esbuild.mjs` outputting to `src/extension/dist/webview/`). Implement:
  - `src/webview/src/bridge.ts`: `acquireVsCodeApi` and the contract validators.
  - `src/webview/src/App.tsx` and `src/webview/src/main.tsx`.
  - `src/webview/src/styles.css`, using only VS Code theme CSS variables, for the light, dark and high-contrast themes.

  T075 must pass. Add `src/webview` to the root `workspaces` and re-run `npm install` to update `package-lock.json`. Add the Webview build to `npm run build`, and add `src/webview` to the root `tsconfig.json` references. Add `react`, `react-dom`, `jsdom`, `@testing-library/react` and the other new packages to `docs/dependencies.md` before adoption (constitution VI).

### Editor harnesses and wiring

- [X] T077 [P] [US4] Create `.vscode/launch.json` (**Run OutboundLens**, which uses `extensionDevelopmentPath=${workspaceFolder}/src/extension` and the `preLaunchTask` `npm: build`), `.vscode/tasks.json` and `.vscode/extensions.json`.
- [X] T078 [P] [US4] Write `tests/scripts-unit/scope-guard.test.ts`. It asserts that:
  - No `*.csproj` or `Directory.Packages.props` references `Microsoft.CodeAnalysis`.
  - The analyzer's dispatcher method allow-list is exactly `["health"]`.
  - No file under `src/extension/src` or `src/webview/src` uses `workspace.fs`, `workspace.findFiles` or `node:fs` (FR-032, US4-AS5, quickstart.md §6).
- [X] T079 [US4] Remove the remaining extension and Webview skips from the T044 aggregates. Run `npm run build && npm run check && npm test` locally on Windows. Then open **PR #2, "F0: walking skeleton"**, confirm that `ci-required` passes on both OSes along with `codeql-required` and `dependency-review`, and merge it.

**Checkpoint**: The walking skeleton works end to end across every boundary, gated by CI on both OSes (SC-006, SC-007, SC-011).

---

## Phase 7: User Story 5 — Documented, reproducible developer setup (Priority: P2)

**Goal**: The fixtures, packaging with content verification, the analyzer packaging ADR and the developer documentation let a new contributor go from a clean checkout to a launched extension in under 30 minutes.

**Independent Test**: Run quickstart.md §3 on a clean machine on Windows and on Linux, following only `docs/development.md`.

### Tests for User Story 5 ⚠️

- [X] T080 [P] [US5] Write the failing tests in `tests/scripts-unit/fixtures-policy.test.ts`. Per data-model.md §3, they assert that:
  - Every project under `tests/fixtures/` has no `PackageReference` and no `package.json` dependencies.
  - No fixture appears in `OutboundLens.Analyzer.slnx`.
  - `tests/fixtures/**` is excluded in `.github/codeql/codeql-config.yml`, `.github/dependabot.yml` (npm and nuget), `eslint.config.mjs` and `.prettierignore`.
  - The canary appears only in fixture and test files, never under `src/` or `docs/`.
- [X] T081 [P] [US5] Write the failing tests in `tests/scripts-unit/package-verify.test.ts` for the VSIX content rules in FR-030 and contracts/developer-commands.md:
  - Required entries: `extension/dist/extension.js`, `extension/dist/webview/*`, `extension/dist/analyzer/OutboundLens.Analyzer.dll` and `LICENSE`.
  - Forbidden entries: `src/`, `tests/`, `fixtures/`, `*.ts` and `*.map`.

  The tests use in-memory zip listings.

### Implementation for User Story 5

- [X] T082 [P] [US5] Create the fixture `tests/fixtures/basic-webapi/`:
  - A `BasicWebApi.csproj` using `Microsoft.NET.Sdk.Web`.
  - `Program.cs`.
  - `appsettings.json` and `appsettings.Development.json`, with a synthetic connection string containing `OUTBOUNDLENS_CANARY_SECRET_9f3c` and a `%ORDERS_API_URL%` environment-variable reference.

  Use synthetic values only (FR-005a, FR-020). Use `.invalid` or `example.com` hostnames, and keep the canary free of any provider secret pattern (no `AccountKey=`, `SharedAccessSignature=`, or AWS-, Azure- or GitHub-style key formats), so that push protection does not block it. If push protection blocks it anyway, use GitHub's "used in tests" bypass and record it in `specs/001-repo-extension-foundation/evidence/governance-gates.md`.
- [X] T083 [P] [US5] Create the fixture `tests/fixtures/worker-with-tests/` with three projects (FR-020, data-model.md §3):
  - `Worker/` (`Microsoft.NET.Sdk.Worker`) with `appsettings.json`.
  - `Shared.Library/`, a class library.
  - `Worker.Tests/`, with `IsTestProject=true` and no package references.
- [X] T084 [US5] Implement `scripts/package-verify.ts`, and wire the root scripts. T080 and T081 must pass.
  - `package` runs `vsce package --no-dependencies` from `src/extension`, writing `artifacts/outboundlens-<version>.vsix`; it adds `@vscode/vsce` as a devDependency, which is recorded in `docs/dependencies.md` before adoption (constitution VI).
  - `package:verify` runs the verifier.
- [X] T085 [P] [US5] Write `docs/adr/0001-analyzer-packaging.md`, recording the research R5 decision. It must separate the **build toolchain** (.NET 10 SDK 10.0.x via `global.json`) from the **runtime requirement** (.NET 10 runtime or newer, through `RollForward=Major`) (FR-031). Also record the alternatives that were rejected and the revisit trigger.

  Also update `docs/governance/architecture.md` §6, replacing "decide and document during F0" with the decisions made in F0 (constitution IV):
  - framework-dependent analyzer packaging, with a link to ADR 0001;
  - NDJSON framing for the host↔analyzer protocol;
  - JSON Schema 2020-12 contracts with precompiled Ajv validators;
  - the `.slnx` solution format.
- [X] T086 [P] [US5] Write `docs/development.md`, containing:
  - The prerequisites with minimum versions (FR-019a).
  - The full command list, copied from contracts/developer-commands.md (FR-019).
  - The folder map, with the responsibility of each path (FR-017).
  - The analyzer environment allow-list (FR-023a).
  - The launch steps (**Run OutboundLens**).
  - Line-ending notes (FR-018b).
  - Troubleshooting for each prerequisite failure message.
- [X] T087 [US5] Update `README.md` with quick-start commands and links to `docs/development.md`, `docs/repository-governance.md`, `docs/adr/` and `docs/governance/`.
- [X] T088 [US5] Run the clean-checkout validation from quickstart.md §3, timed, in a fresh clone on Windows and on Linux (SC-005 conditions). Record the wall-clock times and the outputs in `specs/001-repo-extension-foundation/evidence/clean-checkout.md`.
- [X] T089 [US5] Open **PR #3, "F0: fixtures, packaging and developer docs"**. All three required checks must pass. Merge it.

**Checkpoint**: Every user story is complete and independently verified.

---

## Phase 8: Polish & Cross-Cutting Concerns

- [X] T090 Run the manual walking-skeleton checks from quickstart.md §4: the light, dark and high-contrast themes; keyboard-only operation; and the `dotnetPath` failure path. Record the results with screenshots in `specs/001-repo-extension-foundation/evidence/walking-skeleton.md`.
- [X] T091 Re-confirm that `engines.vscode` and `@types/vscode` equal the current stable VS Code release on the day PR #3 merges (FR-027a), and update them through a PR if not.
  > **Result (2026-12-08):** The final F0 pull request was numbered #4, not #3, because the US4 PR became #3. It merged on 2026-12-08, when the current stable VS Code was 1.149.1 (`update.code.visualstudio.com/api/releases/stable`). `engines.vscode: ^1.149.0` matches. `@types/vscode` is still published only up to 1.146.0, so the recorded T062 deviation stands. No change was needed.
- [X] T092 Collect the success-criteria evidence in `specs/001-repo-extension-foundation/evidence/success-criteria.md`:
  - SC-010: the median CI duration across the F0 PRs.
  - SC-011: the timings from the T069 and T070 logs.
  - SC-012: the final `npm run verify:github` output.
  - SC-004: the run history for the delivery period.
  - SC-009: the scope-guard result.
- [X] T093 Do a security review pass: confirm that secret scanning, push protection and CodeQL show no open alerts, that the dependency-review results are clean, and that the CSP and the environment allow-list match FR-023a and FR-024. Record any approved exceptions with their risk, mitigation, owner and review date (constitution VI).
- [X] T094 Reconcile the specification with what was delivered (constitution VII). Update `spec.md`, `plan.md`, `research.md` and `contracts/` for any accepted deviation discovered during implementation. Confirm that `docs/dependencies.md` matches both lockfiles exactly, that no "not yet present" skips remain in the root aggregate scripts (change the skip-guard test in `tests/scripts-unit/test-config-policy.test.ts` from `it.fails` to `it`; it must pass), and that `docs/governance/architecture.md` reflects the delivered design. Then run `/speckit-analyze` and resolve the findings.
  > **Result (2026-12-08):** The aggregate skips are gone, and `runAggregate` now fails on a missing script. The skip guard is a normal test. `docs/dependencies.md` matches both lockfiles, and its misplaced advisory notes are corrected. Plan, research, spec FR-027a, `contracts/analyzer-protocol.md`, `data-model.md` §3 and architecture §7 are reconciled. `/speckit-analyze` found no critical or high issues. The `diff` exception in T093 was approved by the maintainer. One medium finding remains: T041, the deferred live probes. The low findings are accepted as recorded.

---

## Dependencies & Execution Order

### Phase Dependencies

```text
Phase 1 Setup ─▶ Phase 2 Foundational ─▶ Phase 3 US1 (Stage A commit ▶ Stage B provision)
                                              │
                                              ▼
                     Phase 4 US2 ─┐   (PR #1 = US2 + US3; needs the remote and ruleset from US1)
                     Phase 5 US3 ─┘
                                              │
                                              ▼
                     Phase 6 US4 (PR #2) ─▶ Phase 7 US5 (PR #3) ─▶ Phase 8 Polish
```

### User Story Dependencies

- **US1 (P1)**: Depends only on Phases 1–2. It is the MVP, and it is the only story delivered directly to `main` (as the initial commit).
- **US2 (P1)**: Depends on US1, because the remote and ruleset must exist. It merges together with US3 in PR #1, because the ruleset requires `ci-required` before anything can merge.
- **US3 (P1)**: Depends on US1. It is delivered with US2.
- **US4 (P2)**: Depends on US3, because CI gates its PR. Its code does not depend on US2 or US3.
- **US5 (P2)**:
  - Its fixtures and docs can be written in parallel with US4.
  - T084 (packaging) needs the US4 build outputs.
  - T088 (clean-checkout validation) needs all of US4.

### Within Each Story

- Test tasks come before their implementation tasks, and each test must be shown failing first (Principle V).
- Contracts come before the analyzer and the extension. The analyzer models come before the dispatcher, then the process host. The logger and client come before the panel, then `extension.ts`.
- Each story ends with its PR or live verification task.

---

## Parallel Examples

```text
# Phase 1 — after T001, in parallel:
T002 .gitignore/.gitattributes · T003 .editorconfig · T004 LICENSE/README · T005 SECURITY/CONTRIBUTING
T008 tsconfig · T009 eslint/prettier · T010 vitest · T011 .NET props · T012 fixture props

# Phase 2 — the six test files in parallel, then each implementation:
T015 command-runner.test · T017 git.test · T019 governance-spec.test · T021 github-client.test · T023 check-prereqs.test · T025 verify-github.test

# US2 — the workflow files in parallel after the T035/T036 tests:
T037 codeql.yml · T038 dependency-review.yml · T039 dependabot.yml

# US4 — schemas in parallel; analyzer, extension and Webview test suites in parallel:
T050 analyzer schemas · T051 webview schema · T052 diagnostic and domain schemas
T055 + T056 (analyzer-unit) · T064–T067 (extension-unit) · T075 (webview-unit)

# US5 — fixtures and docs in parallel:
T082 basic-webapi · T083 worker-with-tests · T085 ADR · T086 development.md
```

---

## Implementation Strategy

### MVP First (User Story 1)

1. Phases 1–2 (local).
2. Phase 3: build the provisioning test-first, make the Stage A commit, then run the Stage B live provisioning.
3. **Stop and validate**: `npm run verify:github` passes, and a re-run is idempotent. The governed repository exists.

### Incremental Delivery (one PR per increment)

| Increment | Content | Gate proven |
|---|---|---|
| Initial commit | Phases 1–3 | Provisioning plus verification |
| PR #1 | US2 + US3 | All three required checks run and block; no bypass |
| PR #2 | US4 | The walking skeleton on Linux and Windows |
| PR #3 | US5 | Reproducible setup, packaging, documentation |
| Final | Phase 8 | SC evidence and spec reconciliation |

---

## Notes

- `[P]` means the task touches different files and has no incomplete dependencies.
- Constrained fields are cited as `data-model.md Entity.field`. The canonical constraints live there and are not repeated here, except for task-specific narrowings, which are marked as such.
- Never weaken, skip or retry a test to get a green build (FR-029a).
- Evidence files under `specs/001-repo-extension-foundation/evidence/` feed the PR descriptions (engineering standards §5).
- Commit after each task or logical group, always on a branch after the initial commit, and stop at each checkpoint to validate.
