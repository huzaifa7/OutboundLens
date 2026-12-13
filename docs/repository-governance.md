# Repository Governance

This document is the policy for how changes reach `main` in the OutboundLens repository, and how the repository is provisioned and verified. The single source of truth for the settings is [`scripts/lib/governance-spec.ts`](../scripts/lib/governance-spec.ts); the contract is [specs/001-repo-extension-foundation/contracts/repository-governance.md](../specs/001-repo-extension-foundation/contracts/repository-governance.md).

## Branch and review policy (FR-012)

### How changes reach `main`

- **Pull requests only.** Direct pushes, force pushes and deletion of `main` are blocked by the `main-protection` ruleset.
- **Zero approvals required.** A pull request merges once the three required checks pass. An external review is welcome but not required (FR-008).
- **No bypass.** The ruleset's bypass list is empty, so the rules bind repository administrators and the owner too (FR-006).
- **A broken required check** — including one broken on `main` itself — is fixed through a pull request that makes the check pass. There is no way around the gate.

### Required checks

The check names are stable, and every one is bound to the GitHub Actions app:

| Check               | Produced by                               | Passes when                                                                    |
| ------------------- | ----------------------------------------- | ------------------------------------------------------------------------------ |
| `ci-required`       | `.github/workflows/ci.yml`                | `lint`, every `build-test` leg and every `editor-minimum` leg succeed          |
| `codeql-required`   | `.github/workflows/codeql.yml`            | every CodeQL language analysis succeeds                                        |
| `dependency-review` | `.github/workflows/dependency-review.yml` | no new dependency has a high or critical vulnerability or a disallowed licence |

**Renaming a check (FR-012b).** Whenever a workflow or job that produces a required check is renamed, added or removed, the same pull request must update `scripts/lib/governance-spec.ts`, this table and the live ruleset (`npm run provision:github`), and `npm run verify:github` must pass. A required check name must never be left unproduced, because pull requests would then wait forever. No workflow that produces a required check may use `paths` filters, for the same reason.

**The minimum editor version (Feature 9).** `ci-required` also waits for `editor-minimum` (Linux under a virtual display, and Windows), which runs the integration, navigation and end-to-end editor suites on VS Code 1.149.0, the `engines.vscode` floor, through `OUTBOUNDLENS_VSCODE_VERSION`. No new required check name is added: the job counts toward the existing `ci-required` check, so the ruleset is unchanged. When the supported minimum changes, update `engines.vscode` and the version in `ci.yml` together; `tests/scripts-unit/minimum-version.test.ts` fails if they differ.

### Code scanning (FR-009)

CodeQL runs on pull requests to `main`, pushes to `main`, weekly, and on manual dispatch — never on ordinary feature-branch pushes. A **blocking finding** is either:

- a code-scanning security alert of **high** or **critical** severity; or
- any code-scanning alert of **error** level.

Either one blocks merging through the ruleset's `code_scanning` rule, once the gate is enabled (see [the code-scanning gate](#the-code-scanning-gate-two-phases)).

### Dependency review (FR-011)

- **Severity threshold:** a pull request fails if it introduces a dependency with a known vulnerability of **high** or **critical** severity. This applies to runtime, development and unknown-scope dependencies alike (`fail-on-scopes`), because almost every package in this repository is a devDependency. Low and moderate vulnerabilities do not block merging; they stay visible through Dependabot alerts.
- **Licence allow-list:** every new dependency's licence must be compatible with Apache-2.0: MIT, Apache-2.0, BSD-2-Clause, BSD-3-Clause, ISC, 0BSD, CC0-1.0, Unlicense, BlueOak-1.0.0, Python-2.0, CC-BY-4.0.
- **Exceptions:** a dependency whose licence is not on the list may be allowed only through `allow-dependencies-licenses` in `dependency-review.yml`, and only with a row below giving its rationale, risk, owner and review date.

| Dependency | Licence | Rationale | Owner | Review date |
| ---------- | ------- | --------- | ----- | ----------- |
| _None_     |         |           |       |             |

### Dependabot pull requests (FR-010a)

Dependabot checks npm, NuGet and GitHub Actions weekly (fixtures excluded) and groups minor and patch updates. Its pull requests are treated like any other: they must pass the same three required checks, they are **never auto-merged**, and they cannot bypass protection. A maintainer reviews and merges them. Dependabot pull requests are untrusted code for CI purposes (FR-016), and F0 workflows use no repository secrets at all.

### Release candidate workflow

`.github/workflows/release-candidate.yml` is started by hand with a revision. It is not a required check and does not change the ruleset. It has `contents: read` only, uses no secret, and never publishes, tags or creates a release. Publishing is the maintainer's, as described in [publishing](release/publishing.md).

### Feedback labels and forms

Feedback goes to the issue tracker through one form for each kind, in `.github/ISSUE_TEMPLATE/`: `defect`, `limitation`, `request` and `question`. Each form applies the label of its kind; blank issues are off, and security problems go to private reporting. Provisioning creates the labels that are missing and changes no other label. A limitation or request the current release will not address is added to [next release](next-release.md).

### Security settings

Vulnerability alerts, automated security updates, secret scanning with push protection, and private vulnerability reporting are enabled (FR-005, FR-010, FR-010b). Security issues are reported privately, as described in [SECURITY.md](../SECURITY.md).

## Provisioning

The remote repository is created and governed by one command. Nobody creates it by hand on the website (FR-001).

```sh
npm run provision:github -- [--owner <login|org>] [--name OutboundLens] [--dry-run] [--enable-code-scanning-gate]
```

### Prerequisites

- Node.js 24 LTS or later, Git, and the GitHub CLI (`gh`).
- `gh` authenticated with github.com using a token with the **`repo`** and **`workflow`** scopes:

  ```sh
  gh auth login -s repo,workflow       # or, if already logged in:
  gh auth refresh -s repo,workflow
  ```

- A local branch `main` with at least one commit. When the repository does not exist yet, `main` must be checked out, because `gh` pushes the current branch.

### Owner rule (FR-002)

The intended owner is the authenticated account by default. Pass `--owner <org>` to use an organisation instead; your account must be an organisation admin, or the organisation must let members create public repositories.

### Related and unrelated remotes (FR-003)

If a repository with the intended name already exists, provisioning reuses it only when it is **related**:

- its `main` branch is empty; or
- its `main` head is an ancestor of, or equal to, local `main` (the remote is behind or level); or
- local `origin` already points to it, and after fetching, local `main` is an ancestor of the remote `main` (the remote is ahead, for example after merged pull requests).

Anything else is **unrelated**, including diverged histories, and provisioning stops without changing anything. A local `origin` that points anywhere other than the intended repository also stops provisioning.

Provisioning never pushes to a remote that already has commits on `main`; on a related remote it only reconciles settings and the ruleset. A fetch, when needed, writes only `refs/remotes/origin/main` and never changes a local branch.

### What it does, in order

1. Create the public repository from the local source, set it as `origin` and push `main` (or reuse a related repository).
2. Set `main` as the default branch.
3. Create or update the `main-protection` ruleset, immediately after the push (FR-004).
4. Enable vulnerability alerts, automated security fixes, secret scanning with push protection, and private vulnerability reporting; set the CodeQL default setup to `not-configured` (the advanced workflow is used instead).
5. Create the feedback labels that are missing: `defect`, `limitation`, `request`, `question`.

Each step prints `created`, `updated`, `unchanged` or `skipped`. `--dry-run` prints `would create` / `would update` and changes nothing.

### Exit codes

| Code | Meaning                                                                                                                                                            |
| ---- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| 0    | Success                                                                                                                                                            |
| 1    | Failure, including a platform rejection of a control (the failing control is named) or a failed fetch                                                              |
| 2    | Missing prerequisite: `gh`, authentication, token scopes, owner permission, local `main`, or (with `--enable-code-scanning-gate`) no CodeQL analysis on `main` yet |
| 3    | Unsafe target: an unrelated or diverged repository, a non-public repository, or an `origin` that points elsewhere                                                  |

### Re-running is safe

Provisioning detects the state reached by any earlier run, including an interrupted one, and completes only the remaining steps. A re-run against a fully governed repository reports every step as `unchanged` or `skipped` and makes no changes (SC-002).

### The code-scanning gate (two phases)

The ruleset's `code_scanning` rule evaluates CodeQL results, and `main` has none until the first CodeQL run after the first pull request merges. Because nobody can bypass the ruleset, applying that rule up front could block the first pull request forever. So:

1. Initial provisioning applies the **base** ruleset: every rule except `code_scanning`. Until the gate is on, the required `codeql-required` check alone gates merges.
2. Once the first CodeQL analysis on `main` completes, run `npm run provision:github -- --enable-code-scanning-gate`. It adds the rule and refuses if no analysis exists yet. Re-runs never remove the rule.

## Verification

```sh
npm run verify:github -- [--owner <login|org>] [--name OutboundLens]
```

A read-only check that compares the live settings with this policy (FR-012a). It prints one `PASS`, `FAIL` or `PENDING` line per setting and exits 0 only when nothing fails. It confirms that each required check is bound to the GitHub Actions app, so a status of the same name posted by another source cannot satisfy it. The code-scanning gate is reported as `PENDING` until `main` has a CodeQL analysis, and as `FAIL` if an analysis exists but the rule is missing.
