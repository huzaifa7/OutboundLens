# Feature Specification: Repository and Extension Foundation (Feature 0)

**Feature Branch**: `001-repo-extension-foundation`

**Created**: 2026-12-08

**Status**: Delivered 2026-12-08 (main at `f25e7bf`; evidence in [`evidence/`](evidence/))

**Input**: User description: "Feature 0 — Repository and extension foundation" (OutboundLens Product Requirements, Notion: https://app.notion.com/p/Feature-0-Repository-and-extension-foundation-4308326088c2812bad5dc9ee77af9fdd)

**Goal**: As a senior software engineer, I want a secure, governed source repository and a runnable editor-extension walking skeleton, so that feature development can begin on a reliable foundation without reworking infrastructure later.

> **Note on terminology**: This is an engineering-foundation feature. Its "users" are the maintainers and contributors of OutboundLens, and the hosting platform (GitHub), the editor (VS Code) and the component boundaries (extension host, Webview, contracts, .NET analyzer) are fixed by the approved constitution and architecture reference. They are named here as the subject of the requirements, not as implementation choices. Tooling selection (package manager, test frameworks, action versions, etc.) is deferred to the plan.

## Clarifications

### Session 2026-12-08

- Q: Repository visibility? → A: Public.
- Q: Licence? → A: Apache-2.0.
- Q: Which operating systems must CI build and test on (and the extension officially support) for Feature 0? → A: Linux and Windows (macOS deferred).
- Q: Should repository administrators, including the owner, be bound by the `main` branch protection rules, or may they bypass them? → A: Administrators are bound by all rules; no bypass.
- Q: At what vulnerability severity should the dependency-review check block a pull request? → A: High or above.
- Q: Which VS Code versions must the extension support and be tested against in F0? → A: Current stable only; declared minimum is the stable version at F0 completion.

### Requirements-quality review 2026-12-08

Fixes from [checklists/governance-ci.md](checklists/governance-ci.md) (CHK001–CHK046) are folded into this spec. Each changed or new requirement is tagged with the checklist item it addresses, e.g. `(CHK001)`.

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Provision the governed remote repository (Priority: P1)

A maintainer has a local OutboundLens project directory with Git initialised and opened in VS Code. They run the documented F0 provisioning task. The task verifies they are authenticated with the hosting platform and own the intended destination, creates the remote repository as a public repository under the intended owner, connects it as `origin`, makes `main` the default branch and pushes the initial project and Spec Kit commit — without the maintainer ever creating the repository by hand on the website.

**Why this priority**: Every other F0 capability (branch protection, required checks, CI, security scanning) depends on the remote repository existing. Without it nothing else can be governed or verified.

**Independent Test**: From a local repository with no remote, run the provisioning task with valid credentials and confirm the remote exists, is the `origin`, uses `main` as default and contains the initial commit. Re-run it and confirm it is idempotent. Run it without credentials and confirm it stops with an exact prerequisite message.

**Acceptance Scenarios**:

1. **Given** the developer has opened a locally initialised Git repository in VS Code, **When** the provisioning task runs with authenticated platform access, **Then** the OutboundLens repository is created as a **public** repository under the intended owner, connected as `origin`, configured with `main` as its default branch, populated with the initial project and Spec Kit commit, and the `main` protection rules are applied in the same run (CHK018, CHK038).
2. **Given** the intended remote repository already exists and is the OutboundLens repository, **When** the provisioning task runs again, **Then** it detects and reuses that repository without creating a duplicate or altering its history.
3. **Given** a repository with the intended name exists but is unrelated, as defined in FR-003, **When** the provisioning task runs, **Then** it stops with a clear explanation and does not overwrite, replace or push to that repository.
4. **Given** the platform command-line tool is missing or not authenticated, **When** the provisioning task runs, **Then** it reports the exact missing prerequisite and stops, without falling back to manual website creation.

---

### User Story 2 - Protect `main` with enforced quality and security gates (Priority: P1)

A maintainer wants every change to `main` to arrive through a pull request that has passed the project's CI, code-scanning and dependency-review checks. Direct pushes, force pushes, branch deletion and merges without a pull request are blocked. An external human approval is optional, not mandatory.

**Why this priority**: The constitution (Principles VI, VII) requires that quality and security gates are enforced by branch protection, not by convention. Feature 1 must not start on an ungoverned repository.

**Independent Test**: Attempt a direct push, a force push and a branch deletion on `main` and confirm each is rejected. Open a pull request with a failing or missing required check and confirm merge is blocked; once all required checks pass, confirm merge is permitted without an external approval.

**Acceptance Scenarios**:

1. **Given** the `main` protection policy is configured, **When** a contributor attempts to push directly, force-push, delete the branch or merge without a pull request, **Then** each action is blocked, the review policy is documented in the repository, and the outcome of each attempt is recorded as evidence in the F0 pull request (CHK036).
2. **Given** required merge checks are configured, **When** a pull request has a missing or failing CI, code-scanning or dependency-review result, **Then** the merge is blocked.
3. **Given** all required checks pass on a pull request, **When** no external reviewer has approved it, **Then** the merge is not blocked by an approval-count requirement.
4. **Given** code scanning is configured, **When** a pull request targets `main` or changes are pushed to `main`, **Then** code-scanning analysis runs and reports success when no blocking finding exists. A blocking finding is defined in FR-009 (CHK012).
5. **Given** dependency monitoring is enabled, **When** the repository security settings are inspected, **Then** vulnerability alerts, automated security updates and version-update configuration are active for GitHub Actions and every package ecosystem present (including npm and NuGet).
6. **Given** a pull request targets `main` and introduces a dependency with a known vulnerability of high or critical severity, **When** the dependency-review check evaluates it, **Then** the check fails and blocks the merge.

---

### User Story 3 - Automated CI on the right triggers (Priority: P1)

A contributor opens a pull request to `main` and CI runs automatically, covering formatting, linting, type checking, build, packaging validation and all applicable test suites. CI also runs on every commit that lands on `main`. A maintainer can start CI manually on `main` or any feature branch, but ordinary feature-branch pushes do not trigger it.

**Why this priority**: CI is a required merge gate (Story 2) and the executable proof that the walking skeleton (Story 4) builds and passes from a clean checkout.

**Independent Test**: Open a pull request to `main` and observe automatic CI; merge it and observe CI on `main`; push to a feature branch without a pull request and observe no CI run; manually dispatch CI on a feature branch and observe it run against that branch.

**Acceptance Scenarios**:

1. **Given** a pull request targets `main` or a commit is pushed to `main`, **When** the CI workflow is triggered, **Then** the full CI pipeline runs automatically.
2. **Given** a maintainer manually dispatches CI on `main` or a feature branch, **When** the run starts, **Then** CI runs against the selected branch.
3. **Given** a commit is pushed to a feature branch with no pull request to `main`, **When** the push completes, **Then** the main CI workflow does not run automatically.
4. **Given** CI runs on a clean checkout, **When** formatting, lint, type checking, build, packaging validation and automated tests execute, **Then** all applicable checks pass using least-privilege workflow permissions.
5. **Given** a pull request originates from untrusted code, as defined in FR-016, **When** CI runs, **Then** no repository secrets are exposed to that code (CHK017).

---

### User Story 4 - Runnable walking skeleton across all component boundaries (Priority: P2)

A developer launches the extension in a VS Code Extension Development Host. The extension starts and shows its initial Webview panel. The extension host and Webview exchange a validated message, and the extension invokes the separate .NET analyzer process using the versioned standard-input/output protocol, receiving a clearly identified placeholder/health response that is validated against its schema. No business discovery is performed.

**Why this priority**: This proves the architecture boundaries mandated by Principle IV work end-to-end before any business feature is built, so Feature 1 does not have to repair the foundation. It follows Stories 1–3 because it is verified through the CI those stories establish.

**Independent Test**: Launch the extension in a development host and confirm the Webview opens; run the automated tests that prove the host/Webview round-trip and the analyzer protocol round-trip with schema validation.

**Acceptance Scenarios**:

1. **Given** the extension walking skeleton is built, **When** a developer launches it in the Extension Development Host, **Then** the extension starts and displays its initial Webview.
2. **Given** the extension host and Webview are running, **When** the host sends a message and receives the Webview response, **Then** an automated test demonstrates a validated message round-trip.
3. **Given** the analyzer process is available, **When** the extension invokes it using the versioned standard-input/output protocol, **Then** the response is schema-validated and is clearly identified as a placeholder/health response.
4. **Given** the Webview or analyzer sends a message that is not on the allow-list or fails schema validation, **When** the receiver processes it, **Then** the message is rejected and a diagnostic is recorded without exposing message contents that could contain secrets.
5. **Given** Feature 0 is complete, **When** the implementation is reviewed against the scope boundary, **Then** no Feature 1 configuration discovery or later business functionality exists.

---

### User Story 5 - Documented, reproducible developer setup (Priority: P2)

A new contributor clones the repository and follows the documented setup commands. Dependencies install, all components build, all tests pass, the extension launches and the expected local package/build outputs are produced. The folder structure, contracts, packaging strategy and common commands are documented.

**Why this priority**: Reproducibility from a clean checkout is required by the engineering standards and is what lets humans and coding agents start Feature 1 without rediscovery.

**Independent Test**: On a clean machine meeting the documented prerequisites, follow only the documented steps and confirm each step succeeds and produces the documented outputs.

**Acceptance Scenarios**:

1. **Given** a developer starts from a clean checkout, **When** they follow the documented setup commands, **Then** dependencies install, components build, tests pass, the extension launches and the expected local package/build outputs are produced.
2. **Given** the walking skeleton is complete, **When** the repository structure is inspected, **Then** the documented folders exist for extension host, Webview, contracts, analyzer, each test category, fixtures, workflows, repository configuration, documentation, scripts and Spec Kit artefacts.
3. **Given** the repository is initialised, **When** manifests, project files and developer configuration are inspected, **Then** package manifests and lockfiles, the .NET solution and projects, `.gitignore`, `.editorconfig`, validation configuration and developer documentation are committed.
4. **Given** the repository is initialised, **When** workflow and dependency-automation files are inspected, **Then** CI, code scanning, dependency review and Dependabot configuration cover GitHub Actions and all package ecosystems in use.
5. **Given** the test harnesses are configured, **When** unit, integration and VS Code extension smoke tests run, **Then** each applicable harness passes and is wired into CI.
6. **Given** Feature 0 is completed, **When** the documentation is inspected, **Then** the selected analyzer packaging/runtime strategy (self-contained vs. runtime-dependent) and its rationale are documented.

---

### Edge Cases

- Platform CLI installed but authenticated as a different account than the intended owner → provisioning stops and names the mismatch; nothing is created.
- Local repository already has an `origin` pointing at a different repository → provisioning stops without changing the remote configuration.
- Local default branch is not named `main` → provisioning reports it, or the documented procedure establishes `main` before push; it never pushes to an unintended default branch.
- Provisioning interrupted at any step, for example:
  - the remote was created but the push failed;
  - the push succeeded but the protection rules failed;
  - security settings were applied only in part.

  Re-running provisioning detects the state reached and completes the remaining steps. Until every step has succeeded, the governance verification (FR-012a) fails and names the missing controls, so a partly provisioned repository is never reported as governed (CHK039).
- The platform rejects a governance control (an API error, or a feature unavailable) → provisioning exits non-zero and names the control it could not apply. F0 is not complete until the gap is resolved or an approved exception is recorded (CHK040).
- A required check is broken on `main` itself (e.g., a CI configuration error) → the fix still goes through a pull request. There is no administrator bypass, so the fix pull request must make the check pass.
- A required check is renamed or removed from a workflow → this is governed by FR-012b (CHK041).
- A new stable VS Code release appears after F0 is complete and breaks a test → this is governed by FR-027a (CHK042).
- A smoke test fails intermittently → this is governed by FR-029a (CHK043).
- A Dependabot pull request → it is treated like any other pull request (FR-010a) (CHK031).
- Analyzer process missing, fails to start, exits non-zero, times out or returns malformed/incompatible-version output → the extension shows an actionable diagnostic and does not crash; the failure is covered by a test.
- Webview sends an unknown message type or malformed payload → message is rejected and logged without its contents.
- Contributor has a missing or unsupported toolchain version → this is governed by FR-019a (CHK046).
- Platform differences between Linux and Windows (path separators, line endings, executable naming, process launch and shell behaviour) → the full CI suite runs on both operating systems, line endings are normalised by the repository (FR-018b), and the analyzer launch and stdin/stdout protocol smoke tests pass on both.
- Fixture repositories containing excluded test projects must not be mistaken for OutboundLens's own tests or production code by build, lint or CI.

## Requirements *(mandatory)*

### Functional Requirements

**Repository provisioning and source control**

- **FR-001**: F0 MUST provide a provisioning task that creates the remote OutboundLens repository from the existing local repository using an authenticated command-line or API workflow, with no manual website creation step.
- **FR-002**: Before creating anything, the provisioning task MUST verify the following and MUST stop with the exact missing prerequisite if any check fails:
  - the platform CLI is installed;
  - it is authenticated with the permissions needed to create repositories, change their administration settings, and push workflow files (CHK003);
  - the **intended owner** is valid. The intended owner is the authenticated account by default, or an organisation named explicitly when provisioning is invoked. The authenticated account must be able to create repositories there (CHK002).
- **FR-003**: The provisioning task MUST be idempotent. It MUST detect and reuse the intended existing remote, and MUST NOT overwrite, replace or push to an unrelated repository. An existing remote counts as **related** if any of these is true; otherwise it is **unrelated** (CHK013):
  - its `main` branch is empty;
  - its `main` head commit is an ancestor of, or equal to, local `main` (the remote is behind or level);
  - local `origin` already points to the intended repository, and after fetching, local `main` is an ancestor of the remote `main` head (the remote is ahead, for example after merged pull requests).

  Provisioning never pushes to a related remote that is ahead; it reconciles only settings and the ruleset. To check the third case it MAY fetch from the intended repository, and it MUST NOT change any local branch while doing so.

  An existing local `origin` that points anywhere other than the intended repository MUST also stop provisioning, with nothing changed.
- **FR-004**: The provisioning task MUST:
  - create the repository under the intended owner with **public** visibility;
  - register it as `origin`;
  - set `main` as the default branch;
  - push the initial commit;
  - apply the `main` protection rules (FR-006 to FR-008) in the **same run, immediately after the initial push and before any other change reaches `main`**.

  No commits other than the initial commit may land on `main` before the governance verification (FR-012a) passes (CHK038).
- **FR-005**: The repository MUST be initialised with:
  - a README;
  - an **Apache-2.0** `LICENSE` file;
  - `.gitignore` and `.editorconfig`;
  - Spec Kit configuration;
  - baseline engineering documentation (constitution, architecture, engineering standards);
  - a `SECURITY.md` vulnerability-disclosure policy that tells reporters to use the platform's private vulnerability reporting rather than public issues (CHK006).

  Private vulnerability reporting MUST be enabled.
- **FR-005a**: The repository MUST NOT contain secrets, credentials, tokens, or real infrastructure hostnames, connection strings or account identifiers. Fixtures and examples MUST use only synthetic values. Blocking detected secrets at push time is required by FR-010b (CHK005).

**Branch protection and security automation**

- **FR-006**: `main` MUST be protected so that direct pushes, force pushes and branch deletion are blocked and all changes arrive through pull requests. These rules MUST apply to repository administrators and the owner as well; no bypass is permitted. A broken required check is fixed through a pull request.
- **FR-007**: Pull requests to `main` MUST NOT be mergeable unless the CI, code-scanning and dependency-review checks have all passed; a missing required check MUST block merge.
- **FR-008**: Branch protection MUST NOT require a minimum number of external human approvals.
- **FR-009**: Code scanning MUST be enabled and MUST run for pull requests targeting `main`, for pushes to `main`, on a weekly schedule, and on manual dispatch. It MUST NOT run automatically on ordinary feature-branch pushes, matching FR-014 (CHK021). A **blocking finding** is either of these, and either one MUST block merging (CHK012, CHK022):
  - a code-scanning security alert of **high** or **critical** severity;
  - any code-scanning alert of **error** level.

  This keeps code scanning consistent with the dependency-review threshold (FR-011) and the constitution's critical/high rule.

  The code-scanning merge gate is enabled once the first CodeQL analysis completes on `main`. Until then, the required `codeql-required` check alone gates merges, and governance verification reports the gate as pending. After that analysis exists, a missing gate is a verification failure.
- **FR-010**: Dependabot alerts and security updates MUST be enabled, and version updates MUST be configured weekly for GitHub Actions and every package ecosystem present (including npm and NuGet). Fixture repositories MUST be excluded from dependency updates.
- **FR-010a**: Dependabot pull requests MUST pass the same required checks as any other pull request. They MUST NOT be auto-merged or bypass protection; a maintainer merges them (CHK031).
- **FR-010b**: Secret scanning and secret-scanning push protection MUST be enabled, so that a push containing a detected secret is blocked (CHK001, CHK005).
- **FR-011**: A dependency-review check MUST run for pull requests targeting `main` and MUST fail in either of these cases (CHK011):
  - the pull request introduces a dependency with a known vulnerability of **high** or **critical** severity;
  - the pull request introduces a dependency whose licence is not on a documented allow-list of licences compatible with Apache-2.0.

  Low and moderate vulnerabilities MUST NOT block merging; they remain visible through Dependabot alerts. Any licence exception MUST be listed explicitly, with its rationale. The severity threshold and the licence allow-list MUST be documented.
- **FR-012**: The branch-protection and review policy MUST be documented in the repository (CHK004, CHK020). The policy MUST state:
  - that changes reach `main` only through pull requests;
  - that zero approvals are required;
  - that there is no administrator or owner bypass;
  - how a broken required check is fixed (through a pull request);
  - how Dependabot pull requests are handled;
  - the three required check names, which are stable: `ci-required`, `codeql-required` and `dependency-review`.
- **FR-012a**: A read-only governance verification command MUST compare the live repository settings with the documented policy (FR-004 to FR-012, FR-010b) and exit non-zero, naming each mismatch. It MUST also confirm that each required check is bound to the GitHub Actions source, so a check of the same name posted by another source cannot satisfy it (CHK045).
- **FR-012b**: Whenever a workflow or job that produces a required check is renamed, added or removed, the same pull request MUST update the protection rules and the documented check names. Governance verification MUST then pass. A required check name MUST never be left unproduced, which would leave pull requests permanently pending (CHK041).

**Continuous integration**

- **FR-013**: CI MUST run automatically for pull requests targeting `main` and for every push to `main` (including merge commits).
- **FR-014**: CI MUST be manually runnable on `main` and on any feature branch, and MUST NOT run automatically on ordinary feature-branch pushes.
- **FR-015**: CI MUST run formatting, linting, type checking, build, packaging validation, and all seven test harnesses listed in FR-029. The build, packaging and all harnesses MUST run on both Linux (x64) and Windows (x64), and a failure on either operating system fails the required CI check. Formatting, linting and type checking MAY run on one operating system, because FR-018b makes their results OS-independent. macOS is not a supported or tested platform in F0 (CHK025).
- **FR-015a**: Compiler and analyzer warnings MUST be treated as errors in all components, and lint MUST allow zero warnings. Any exception MUST be documented and approved (CHK027).
- **FR-015b**: CI runs on pull requests MAY be cancelled when a newer commit is pushed to the same pull request. CI runs on `main` MUST NOT be cancelled; every commit to `main` gets a complete run (CHK032).
- **FR-016**: Workflows MUST meet all of the following (CHK014, CHK017):
  - **Least-privilege permissions.** Read-only repository access by default. Elevated permissions are granted per workflow only where needed, for example to upload code-scanning results.
  - **Pinned actions.** **Every** action reference, including first-party GitHub actions, MUST be pinned to a full immutable commit SHA. There are no exceptions in F0.
  - **No secrets for untrusted code.** Untrusted code means any pull-request code whose head branch is not in this repository (forks) and any Dependabot-authored pull request. Workflows that run such code MUST NOT have access to repository secrets or a write-scoped token. F0 workflows MUST NOT use repository secrets at all.

**Repository structure and tooling**

- **FR-017**: F0 MUST create and document the complete folder structure, with distinct locations for: extension host, Webview UI, shared versioned contracts, .NET analyzer (solution and projects), extension unit tests, extension integration tests, Webview unit tests, analyzer unit tests, analyzer integration tests, extension end-to-end tests, test fixtures, workflows, dependency automation, scripts, documentation and Spec Kit artefacts. The baseline layout in the Product Requirements MUST be followed; minor naming changes are acceptable if responsibilities remain explicit and documented.
- **FR-018**: Root and package manifests, committed lockfiles, .NET solution/project files with lock configuration, and formatting/lint/type-check/test configuration MUST be committed.
- **FR-018a**: CI and the documented setup MUST install dependencies exactly as recorded in the committed lockfiles, for both npm and NuGet. A lockfile that is out of date with its manifest MUST fail the install rather than be silently updated (CHK026).
- **FR-018b**: The repository MUST normalise line endings (LF in the repository, with documented exceptions for Windows-only script types), so that formatting and lint checks give identical results on Linux and Windows (CHK030).
- **FR-019**: A single documented root-level command path MUST exist for exactly this set of tasks (CHK029):
  - install;
  - build;
  - format (write and check);
  - lint;
  - type check;
  - contract-generation check;
  - test (all harnesses, and each harness individually);
  - launch (the Extension Development Host). This is satisfied by the documented VS Code launch configuration, whose pre-launch step runs the root build command;
  - package;
  - package verification;
  - repository provisioning;
  - governance verification.

  Adding a task is a documented change to this list.
- **FR-019a**: Documentation MUST list the required toolchain with minimum versions: Git, Node.js 24 LTS, npm, the .NET 10 SDK, current stable VS Code, the platform CLI (for provisioning only) and, on Linux, a virtual display server for the editor test harnesses. Setup and build commands MUST fail with a message naming the missing or unsupported tool when a prerequisite is not met (CHK046).
- **FR-020**: Representative fixture repositories MUST be provided containing configuration, production code and test projects that future analysis must exclude.

**Contracts, boundaries and diagnostics**

- **FR-021**: F0 MUST define versioned, typed contracts for: application records, external-dependency records, application-to-dependency attribution, source evidence (with optional containing class/method metadata), categories, and diagnostics. Contracts MUST NOT include class/method graph nodes, internal edges or call-graph structures.
- **FR-021a**: Every file path in a contract MUST be relative to the workspace. Contracts MUST reject absolute paths, drive letters, backslash separators and parent-directory (`..`) segments, so that no repository-derived path can point outside the workspace (CHK010).
- **FR-022**: Host/Webview messages and analyzer protocol messages MUST be validated at runtime against these contracts. A message not on the allow-list, or failing validation, MUST be rejected with a diagnostic.
- **FR-023**: The analyzer MUST run as a separate process outside the extension host and Webview, communicating via the versioned standard-input/output protocol. The analyzer MUST NOT depend on editor or UI types.
- **FR-023a**: The extension host MUST start the analyzer with a minimal, documented allow-list of environment variables: only those needed to locate and start the .NET runtime and to provide a temporary directory. It MUST NOT pass the full editor environment. The analyzer MUST NOT read environment-variable values for analysis purposes, as constitution Principle III requires (CHK009).
- **FR-023b**: The location of the .NET runtime used to start the analyzer MAY be set only in user-level or machine-level settings. Workspace or folder settings MUST NOT be able to change which executable the extension runs (CHK008).
- **FR-023c**: The extension MUST be disabled in untrusted (Restricted Mode) workspaces and in virtual workspaces in F0. Enabling limited operation in untrusted workspaces is a decision deferred to a later feature (CHK007).
- **FR-024**: The Webview MUST NOT access repository files. Its content-security policy MUST at minimum (CHK015):
  - deny all sources by default;
  - allow scripts only through a per-render random nonce;
  - forbid `unsafe-eval` and inline scripts;
  - allow styles, images and fonts only from the extension's own Webview resources;
  - forbid network connections.

  Local resource access MUST be restricted to the extension's built Webview assets.
- **FR-025**: Structured logging MUST support local diagnostics. Logs record message metadata only (type, identifier, duration and outcome) and never message payloads; this one rule applies to normal events and to rejected messages (FR-022) alike (CHK023). Logs MUST NOT contain any of the following **sensitive values** (CHK016):
  - values of configuration keys whose names indicate credentials (password, pwd, secret, token, key, connection string, SAS, signature, credential);
  - user-information and query-string parts of URLs;
  - connection-string values;
  - environment-variable values;
  - raw configuration file contents.
- **FR-026**: Analyzer invocation failures (missing executable, start failure, non-zero exit, timeout, malformed output, protocol version mismatch) MUST produce actionable diagnostics without crashing the extension.

**Walking skeleton**

- **FR-027**: The extension MUST launch in the Extension Development Host and display an initial Webview.
- **FR-027a**: The extension MUST declare a minimum supported editor version: the current stable VS Code release at the time the final F0 pull request (PR #3 in the plan; delivered as PR #4, because a Dependabot PR took #2) merges. That minimum is then fixed, and changes only through a deliberate, documented pull request. Extension integration and end-to-end tests MUST always run against the current stable VS Code release. If a newer stable release breaks a test, the failure is treated as a defect and fixed through a pull request (CHK042). Older versions and pre-release (Insiders) builds are not tested in F0.
- **FR-028**: The extension MUST demonstrate a validated host↔Webview message round-trip and a validated analyzer request/response round-trip; the analyzer response MUST be clearly identified as a placeholder/health response.
- **FR-029**: At least one smoke test MUST exist for each of the **seven** harnesses, and each harness MUST be wired into CI (CHK019). The harnesses are: scripts unit (provisioning and governance scripts), extension unit, extension integration, Webview unit, analyzer unit, analyzer integration, and extension end-to-end.
- **FR-029a**: Tests MUST NOT be automatically retried to hide failures, and MUST NOT be skipped, quarantined or weakened to make a build pass. An intermittently failing test is a defect. Any temporary skip requires a documented rationale and approval in the pull request, as engineering standards §5 require (CHK043).
- **FR-030**: By following only the documented steps, a clean checkout MUST be able to install dependencies, build all components, run all tests and launch the extension. It MUST also produce these **local outputs** (CHK028):
  - The built analyzer, placed with the extension build output.
  - A single installable extension package, written to a git-ignored artifacts folder. The package MUST contain the bundled extension host code, the built Webview assets, the built analyzer and the licence. It MUST NOT contain source files, tests, fixtures or source maps.
- **FR-031**: The analyzer packaging/runtime strategy MUST be decided and documented, with rationale, during F0. The documentation MUST distinguish the **build toolchain** from the **runtime requirement** (CHK024):
  - Build toolchain: all components are built with the .NET 10 SDK (10.0.x only).
  - Runtime requirement: the minimum .NET runtime an end user needs to run the analyzer, and whether newer runtimes are permitted.
- **FR-032**: F0 MUST NOT implement Feature 1 configuration discovery or any later business functionality (no dependency discovery, attribution or graph rendering of real data).

### Key Entities

- **Remote repository**: The hosted OutboundLens repository; attributes: owner, name, visibility, default branch, protection rules, enabled security features (vulnerability alerts, security updates, secret scanning, push protection, private vulnerability reporting).
- **Governance verification result**: The output of FR-012a; one pass/fail entry per expected setting, with expected and actual values.
- **Branch protection policy**: Rules on `main`; attributes: pull-request requirement, required check names, push/force-push/delete restrictions, approval count (zero required).
- **Workflow**: An automated pipeline (CI, code scanning, dependency review); attributes: triggers, permissions, steps/harnesses covered, check name.
- **Contract (versioned)**: A typed, versioned schema shared across process/trust boundaries; includes Application, ExternalDependency, Attribution, SourceEvidence, Category, Diagnostic, and protocol envelopes (request/response, host↔Webview message).
- **Placeholder/health response**: Analyzer reply proving protocol connectivity; carries protocol version and an explicit placeholder marker; no business data.
- **Fixture repository**: A sample .NET repository used by tests; contains configuration, production code and test projects to be excluded.
- **Test harness**: A distinct test suite category with its own runner configuration and smoke test.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: A maintainer can go from a local-only repository to a fully provisioned, protected remote by running one documented task, with zero manual website steps.
- **SC-002**: Re-running the provisioning task against an already-provisioned repository makes zero destructive changes and creates zero duplicate repositories.
- **SC-003**: 100% of attempts to push directly, force-push, delete `main` or merge with a missing/failing required check are blocked, including attempts by repository administrators and the owner.
- **SC-004**: 100% of pull requests to `main` and pushes to `main` trigger CI automatically, and 0 ordinary feature-branch pushes trigger it. This is measured from the repository's CI run history over the F0 delivery period, from provisioning to F0 merge. It is also measured by the explicit feature-branch push check recorded in the F0 pull-request evidence (CHK034).
- **SC-005**: A new contributor reaches a launched extension with a visible Webview, and all tests passing, from a clean checkout in under 30 minutes of wall-clock time, following only the documentation (CHK033). Measurement conditions:
  - The prerequisite toolchain (FR-019a) is already installed.
  - Package downloads are included.
  - The reference machine has at least 4 CPU cores, 16 GB RAM and a broadband connection.
  - Timing is measured once on Windows and once on Linux, and both are recorded in the F0 pull request.
- **SC-006**: Each of the seven test harnesses (FR-029) has at least one passing smoke test executed on both Linux and Windows in every CI run (CHK019).
- **SC-007**: The analyzer health round-trip and host↔Webview round-trip complete successfully in automated tests, and 100% of malformed or disallowed messages in tests are rejected with a diagnostic.
- **SC-008**: Zero sensitive values (FR-025) appear in logs produced during the test suite. This is detected by planting a unique synthetic canary secret in fixtures and test inputs, and asserting that it never appears in any captured extension, Webview or analyzer log output (CHK035).
- **SC-009**: Scope review finds zero Feature 1 or later business functionality in the F0 deliverable.
- **SC-010**: The full required CI pipeline for a pull request completes in 20 minutes or less, measured as the median of the CI runs on the F0 pull request (CHK037).
- **SC-011**: Opening the extension takes under 0.5 seconds of activation time, and the analyzer health round-trip, including starting the analyzer process, completes in under 3 seconds. Both are measured in the automated extension tests on the CI runners (CHK037).
- **SC-012**: Governance verification (FR-012a) reports zero mismatches against the live repository at F0 completion. The result is recorded in the F0 pull request (CHK036).

## Constitution Check

| Principle | How F0 complies |
|---|---|
| I — Product integrity | Contracts model only applications, external dependencies, attribution and evidence; no class/method/call-graph structures (FR-021). Fixtures include excluded test projects (FR-020). |
| II — Evidence-based analysis | Source-evidence and diagnostic contracts defined; analyzer returns only a placeholder, making no runtime claims (FR-021, FR-028). |
| III — Local-first privacy and security | The analyzer runs locally, and no repository data is transmitted. CSP, allow-lists and schema validation apply at trust boundaries, and paths stay inside the workspace. Sensitive values are never logged. The analyzer gets a minimal environment, the runtime path cannot be set by the workspace, and the extension is disabled in untrusted workspaces. Workflows use least privilege, and secret scanning with push protection is on (FR-005a, FR-010b, FR-016, FR-021a–FR-025). |
| IV — Architectural discipline | Separate extension host, Webview, contracts and out-of-process analyzer with versioned contracts and runtime validation (FR-017, FR-021–FR-023). |
| V — Test-first engineering | Every harness has smoke tests wired into CI; failure paths for analyzer invocation and message validation are tested (FR-026, FR-029). |
| VI — Quality and operational excellence | Format, lint, type-check, build and test are enforced in CI and by branch protection, with warnings treated as errors and locked dependency installs. Code scanning, dependency review (vulnerabilities and licences) and Dependabot are enabled. Tests are never retried or quarantined to hide failures, and governance is verified against the live repository (FR-006–FR-016, FR-018a, FR-029a). Progress and cancellation do not apply to F0: the only analyzer operation is a bounded health check with a 15 s timeout and a kill on timeout (FR-026), and there is no user-visible long-running work. They are required from the first scan operation in Feature 1. |
| VII — Specification and change governance | F0 completes the foundation before Feature 1 and explicitly excludes business functionality (FR-032). |

No constitutional exceptions are requested.

## Assumptions

- The repository name is `OutboundLens`. The definition of the intended owner is in FR-002.
- Because the repository is public, branch protection, code scanning, dependency review, secret scanning and private vulnerability reporting are available without a paid plan. **Fallback** (CHK044): if any of these stops being available, governance verification fails (FR-012a) and the gap is handled as in the Edge Cases. F0 is not complete until the gap is resolved, or an approved exception records the risk, the mitigation, the owner and a review date.
- Required checks are produced by GitHub Actions, and FR-012a verifies that binding (CHK045).
- Toolchain versions follow the architecture reference (.NET 10 analyzer; TypeScript extension host; React Webview). All .NET components are built with the .NET 10 SDK. The specific package manager, test runners and lint/format tools are selected in the plan.
- A protected `main` with no required approval count is intended for a solo/small-team project; the owner merges their own pull requests once required checks pass.
- Publishing the extension to a marketplace is out of scope; F0 produces local package/build outputs only.
- Product Requirements and governance documents are the approved source; this spec does not change their scope.
