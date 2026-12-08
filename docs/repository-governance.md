# Repository Governance

This document is the policy for how changes reach `main` in the OutboundLens repository, and how the repository is provisioned and verified. The single source of truth for the settings is [`scripts/lib/governance-spec.ts`](../scripts/lib/governance-spec.ts); the contract is [specs/001-repo-extension-foundation/contracts/repository-governance.md](../specs/001-repo-extension-foundation/contracts/repository-governance.md).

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
