# Contract: Repository Governance

**Applied by**: `npm run provision:github` | **Asserted by**: `npm run verify:github` | **Decisions**: [research.md](../research.md) R8–R13

## Repository

| Setting | Expected |
|---|---|
| Visibility | `public` |
| Default branch | `main` |
| Licence | Apache-2.0 (a `LICENSE` file, detected by GitHub as `apache-2.0`) |
| Vulnerability alerts | enabled |
| Automated security fixes | enabled |
| Secret scanning and push protection | enabled |
| Private vulnerability reporting | enabled (`SECURITY.md` directs reporters to it) |
| Required-check source | Every required check is bound to the GitHub Actions app (FR-012a) |
| Code scanning default setup | `not-configured` (the advanced workflow is used) |

## Ruleset `main-protection`

This payload goes to `POST` or `PUT /repos/{owner}/{repo}/rulesets`:

```json
{
  "name": "main-protection",
  "target": "branch",
  "enforcement": "active",
  "bypass_actors": [],
  "conditions": { "ref_name": { "include": ["~DEFAULT_BRANCH"], "exclude": [] } },
  "rules": [
    { "type": "deletion" },
    { "type": "non_fast_forward" },
    { "type": "pull_request", "parameters": {
        "required_approving_review_count": 0,
        "dismiss_stale_reviews_on_push": false,
        "require_code_owner_review": false,
        "require_last_push_approval": false,
        "required_review_thread_resolution": false } },
    { "type": "required_status_checks", "parameters": {
        "strict_required_status_checks_policy": false,
        "required_status_checks": [
          { "context": "ci-required", "integration_id": 15368 },
          { "context": "codeql-required", "integration_id": 15368 },
          { "context": "dependency-review", "integration_id": 15368 } ] } },
    { "type": "code_scanning", "parameters": {
        "code_scanning_tools": [
          { "tool": "CodeQL", "security_alerts_threshold": "high_or_higher", "alerts_threshold": "errors" } ] } }
  ]
}
```

`15368` is the GitHub Actions app ID. `verify:github` resolves it at runtime rather than trusting the hard-coded value.

**Phasing**: Initial provisioning applies this payload **without** the `code_scanning` rule (the "base" ruleset). `npm run provision:github -- --enable-code-scanning-gate` adds the rule once `main` has a completed CodeQL analysis, and refuses otherwise. Until then, `verify:github` reports `PENDING code_scanning gate` and still exits 0. Once an analysis exists, a missing rule is reported as `FAIL` (research R8).

## Workflow contract

| File | Triggers | Required check | Permissions |
|---|---|---|---|
| `.github/workflows/ci.yml` | `pull_request` → main, `push` → main, `workflow_dispatch` | `ci-required` | `contents: read` |
| `.github/workflows/codeql.yml` | `pull_request` → main, `push` → main, weekly `schedule`, `workflow_dispatch` | `codeql-required` | `contents: read`, `security-events: write`, `actions: read` |
| `.github/workflows/dependency-review.yml` | `pull_request` → main | `dependency-review` | `contents: read` only. There is no PR comment; results appear in the check and the job summary (FR-016) |

These rules apply to every workflow:

- Every `uses:` reference is pinned to a 40-character SHA followed by `# vX.Y.Z`.
- There are no `paths` or `paths-ignore` trigger filters.
- `pull_request_target` is never used.

A scripts-unit test parses the workflow YAML and checks all of these rules.

## Dependabot contract (`.github/dependabot.yml`)

| Ecosystem | Directory | Schedule | Excluded |
|---|---|---|---|
| `npm` | `/` | weekly | `tests/fixtures/**` |
| `nuget` | `/` | weekly | `tests/fixtures/**` |
| `github-actions` | `/` | weekly | — |

Minor and patch updates are grouped per ecosystem.

## Verification output

`verify:github` prints one line per setting, in the form `PASS|FAIL <setting>: expected <x>, actual <y>`. It exits with code 0 only if every setting passes, and code 1 otherwise. It reads settings and never changes them.
