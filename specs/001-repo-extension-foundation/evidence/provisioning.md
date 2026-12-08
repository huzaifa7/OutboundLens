# Evidence: Live Provisioning (T033)

**Date**: 2026-12-08 · **Commit provisioned**: `b527c5c` (initial commit on `main`) · **Requirements**: FR-001 to FR-004, FR-012a, SC-001, SC-002

The owner login is redacted as `<owner>`.

## 1. Dry run — `npm run provision:github -- --dry-run`

No changes were made. The plan:

```text
would create repository: <owner>/OutboundLens (public), origin, push main
would update default-branch: main
would create ruleset: main-protection, base (code_scanning pending)
would update vulnerability-alerts: enabled
would update automated-security-fixes: enabled
would update secret-scanning: secret scanning and push protection enabled
would update private-vulnerability-reporting: enabled
would update codeql-default-setup: not-configured (advanced workflow is used)
```

## 2. Provisioning — `npm run provision:github` (exit 0)

One command, no manual website steps (SC-001).

```text
created    repository: <owner>/OutboundLens (public), origin, push main
updated    default-branch: main
created    ruleset: main-protection, base (code_scanning pending)
updated    vulnerability-alerts: enabled
updated    automated-security-fixes: enabled
updated    secret-scanning: secret scanning and push protection enabled
updated    private-vulnerability-reporting: enabled
updated    codeql-default-setup: not-configured (advanced workflow is used)
Done. Run npm run verify:github -- --owner <owner> --name OutboundLens to verify.
```

## 3. Verification — `npm run verify:github` (exit 0)

Every setting passes. The code-scanning gate is `PENDING` as designed (research R8), until the first CodeQL analysis on `main` (T046).

```text
PASS visibility: expected public, actual public
PASS default_branch: expected main, actual main
PASS licence: expected apache-2.0, actual apache-2.0
PASS vulnerability_alerts: expected enabled, actual enabled
PASS automated_security_fixes: expected enabled, actual enabled
PASS secret_scanning: expected enabled, actual enabled
PASS secret_scanning_push_protection: expected enabled, actual enabled
PASS private_vulnerability_reporting: expected enabled, actual enabled
PASS code_scanning_default_setup: expected not-configured, actual not-configured
PASS ruleset main-protection: expected exactly 1, actual 1 found
PASS ruleset.enforcement: expected active, actual active
PASS ruleset.target: expected branch, actual branch
PASS ruleset.conditions: expected {"ref_name":{"include":["~DEFAULT_BRANCH"],"exclude":[]}}, actual {"ref_name":{"exclude":[],"include":["~DEFAULT_BRANCH"]}}
PASS ruleset.bypass_actors: expected [], actual []
PASS rule deletion: expected present, actual present
PASS rule non_fast_forward: expected present, actual present
PASS rule pull_request.required_approving_review_count: expected 0, actual 0
PASS rule required_status_checks.contexts: expected ["ci-required","codeql-required","dependency-review"], actual ["ci-required","codeql-required","dependency-review"]
PASS rule required_status_checks.strict: expected false, actual false
PASS rule required_status_checks.integration_id ci-required: expected 15368, actual 15368
PASS rule required_status_checks.integration_id codeql-required: expected 15368, actual 15368
PASS rule required_status_checks.integration_id dependency-review: expected 15368, actual 15368
PENDING code_scanning gate: expected CodeQL rule (security >= high_or_higher, alerts >= errors), actual absent; main has no completed CodeQL analysis yet
```

## 4. Re-run — `npm run provision:github` (exit 0)

Every step reports `unchanged` or `skipped`: zero destructive changes and no duplicate repository (SC-002).

```text
unchanged  repository: <owner>/OutboundLens exists (behind-or-level)
unchanged  origin: origin is the intended repository
skipped    push: remote main is behind-or-level; never pushed by provisioning
unchanged  default-branch: main
unchanged  ruleset: main-protection, base (code_scanning pending)
unchanged  vulnerability-alerts: enabled
unchanged  automated-security-fixes: enabled
unchanged  secret-scanning: secret scanning and push protection enabled
unchanged  private-vulnerability-reporting: enabled
unchanged  codeql-default-setup: not-configured (advanced workflow is used)
Done. Run npm run verify:github -- --owner <owner> --name OutboundLens to verify.
```
