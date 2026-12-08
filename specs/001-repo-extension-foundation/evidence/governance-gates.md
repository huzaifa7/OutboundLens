# Evidence: Governance Gates (T041, T046)

**Date**: 2026-12-08 · **Requirements**: FR-006 to FR-016, US2, US3, SC-003, SC-004, SC-012 · **Quickstart**: §2 (G1–G9)

The owner login is redacted as `<owner>`.

## Summary

| Check | What was done | Result | Status |
|---|---|---|---|
| G1 | Direct push to `main` | — | **Deferred** (see below) |
| G2 | Force push to `main` | — | **Deferred** |
| G3 | Delete `main` | — | **Deferred** |
| G4 | Throwaway PR with a failing test | — | **Deferred** |
| G5 | Throwaway PR adding a dependency with a known high-severity vulnerability | — | **Deferred** |
| G6 | Merge PR #1 with all checks green and zero reviews | PR #1 merged as `d3b26c2` with no approving review | Pass |
| G7 | G1–G4 as the owner and administrator | — | **Deferred** |
| G8 | Push the feature branch with no PR open | Zero workflow runs for the branch | Pass |
| G9 | Manually dispatch CI on the feature branch | Run 48158202381: CI `workflow_dispatch` on `001-repo-extension-foundation` succeeded | Pass |

**Deferred checks.** The live push probes (G1–G3, G7) and the throwaway PRs (G4, G5) were not run in this session: the agent's permission policy blocked them as destructive, and the maintainer chose to defer them. They are run and recorded here before F0 is complete (SC-003). Until then, the ruleset contents that enforce them are verified by `verify:github` below: deletion and non-fast-forward rules present, pull request required, the three required checks bound to GitHub Actions, and an empty bypass list.

## PR #1 — "F0: security gates and CI"

All three required checks ran on the pull request and passed on both operating systems:

```text
CodeQL                           pass
analyze (actions)                pass
analyze (javascript-typescript)  pass
build-test (ubuntu-latest)       pass
build-test (windows-latest)      pass
ci-required                      pass
codeql-required                  pass
dependency-review                pass
lint                             pass
```

An earlier run of the same PR showed the gate blocking: `analyze (csharp)` failed ("No source files found", because the repository has no C# code until the analyzer lands), so `codeql-required` failed. The fix analyses C# from the PR that adds C# source, enforced by `workflow-policy.test.ts`.

## After merge (SC-004)

| Run | Workflow | Event | Ref | Conclusion |
|---|---|---|---|---|
| 48158158416 | CI | push | main | success |
| 48158158324 | CodeQL | push | main | success |
| 48158202381 | CI | workflow_dispatch | 001-repo-extension-foundation | success |

## Code-scanning gate (FR-009, research R8)

With a completed CodeQL analysis on `main`, `npm run provision:github -- --enable-code-scanning-gate`:

```text
unchanged  repository: <owner>/OutboundLens exists (ahead)
unchanged  origin: origin is the intended repository
skipped    push: remote main is ahead; never pushed by provisioning
unchanged  default-branch: main
updated    ruleset: main-protection, gated (with code_scanning)
unchanged  vulnerability-alerts: enabled
unchanged  automated-security-fixes: enabled
unchanged  secret-scanning: secret scanning and push protection enabled
unchanged  private-vulnerability-reporting: enabled
unchanged  codeql-default-setup: not-configured (advanced workflow is used)
```

The run exercised the "remote ahead" related case (FR-003): `main` had moved on by the merge, provisioning fetched it, and did not push.

## Verification (SC-012) — `npm run verify:github` (exit 0)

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
PASS code_scanning gate: expected CodeQL rule (security >= high_or_higher, alerts >= errors), actual CodeQL rule (security >= high_or_higher, alerts >= errors)
```
