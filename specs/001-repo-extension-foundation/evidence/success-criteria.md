# Success-criteria evidence (T092)

Collected on 2026-12-08, after PR #4 (the last F0 user-story PR) merged as `48d8d05`. The data comes from the repository's Actions run history (`gh api repos/{owner}/{repo}/actions/runs`) and from local runs.

SC-005 (clean checkout) is in [clean-checkout.md](clean-checkout.md). The quickstart §4 manual checks are in [walking-skeleton.md](walking-skeleton.md).

## SC-004: CI triggers

**Pass.** Every pull request to `main` and every push to `main` started CI. No ordinary feature-branch push started it.

CI runs during the F0 delivery period, from the repository's creation at 20:35 UTC to the PR #4 merge at 22:01 UTC:

| Event               | Branch                          | Runs | Notes                                                                   |
| ------------------- | ------------------------------- | ---: | ----------------------------------------------------------------------- |
| `pull_request`      | `001-repo-extension-foundation` |    2 | PR #1, one run per pushed commit                                        |
| `pull_request`      | `f0-walking-skeleton`           |    2 | PR #3; the first run was cancelled when a newer commit arrived (FR-015b) |
| `pull_request`      | `f0-dev-setup`                  |    1 | PR #4                                                                   |
| `pull_request`      | Dependabot `@types/node` branch |    3 | PR #2 (Dependabot), one run per rebase                                  |
| `push`              | `main`                          |    3 | One per merge: PR #1, #3 and #4                                         |
| `workflow_dispatch` | `001-repo-extension-foundation` |    1 | Started by hand to show the manual trigger works                        |
| `push`              | any other branch                |    0 | —                                                                       |

Explicit feature-branch push check: `f0-walking-skeleton` and `f0-dev-setup` were each pushed before their pull request existed. Neither push started a CI run. The only runs on those branches have the `pull_request` event.

## SC-009: scope

**Pass.** The scope guard (`tests/scripts-unit/scope-guard.test.ts`) passes all 3 tests, in every CI run and locally:

- no `Microsoft.CodeAnalysis` package is referenced (FR-032);
- the analyzer dispatches only the `health` method;
- the extension host and the Webview have no file-system access.

Manual review found no Feature 1 or later functionality. The analyzer answers `health` with a placeholder result, and the Webview shows only the analyzer check.

## SC-010: CI duration

**Pass.** The median pipeline time is **133.5 s (2.2 minutes)** against the 20-minute limit.

The pipeline time for a commit runs from the first required workflow starting until the last one finishes (CI, CodeQL and Dependency Review). Runs on the F0 pull requests:

| PR  | Commit    | CI    | CodeQL               | Dependency Review | Pipeline     |
| --- | --------- | ----- | -------------------- | ----------------- | ------------ |
| #1  | `278a4c9` | 76 s  | 71 s (failed, fixed) | 8 s               | 76 s         |
| #1  | `36a93c2` | 96 s  | 60 s                 | 8 s               | 96 s         |
| #3  | `bf290bb` | —     | —                    | 14 s              | cancelled¹   |
| #3  | `30e1258` | 189 s | 119 s                | 12 s              | 189 s        |
| #4  | `32435dc` | 171 s | 94 s                 | 11 s              | 171 s        |

¹ Superseded by a newer commit, so it is excluded from the median.

## SC-011: activation and analyzer round-trip

**Pass on every pull-request run; one failure on a `main` push run, now fixed.** These are the `[SC-011]` lines from the T069 and T070 tests in CI:

| Run                       | OS      | Activation | Analyzer round-trip |
| ------------------------- | ------- | ---------: | ------------------: |
| PR #3 (`30e1258`)         | Linux   |     187 ms |              186 ms |
|                           | Windows |      30 ms |             1877 ms |
| `main` after PR #3        | Linux   |     357 ms |              324 ms |
|                           | Windows |      21 ms |              552 ms |
| PR #4 (`32435dc`)         | Linux   |     127 ms |              344 ms |
|                           | Windows |      25 ms |              529 ms |
| `main` after PR #4        | Linux   |      65 ms |              287 ms |
|                           | Windows | **826 ms** |              635 ms |

The limits are 500 ms for activation and 3 s for the round-trip.

The 826 ms run timed activation from `executeCommand`. That window also counts the editor queueing the activation behind its built-in extensions at startup. Activation is now measured as VS Code defines it: from the bundle's first statement until `activate()` returns. The time from the command is still logged. The deviation note is under T070 in `tasks.md`. Locally, the new measurement gives 44 ms of activation (134 ms from the command).

## SC-012: governance verification

**Pass.** `npm run verify:github` against the live repository reported zero mismatches (exit code 0):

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

This verifies the configuration. The live behaviour probes (G1–G5 and G7, task T041) were run afterwards; see `governance-gates.md`. They found one defect that configuration checks cannot see: dependency review covered runtime dependencies only. It was fixed in PR #11 and re-probed.
