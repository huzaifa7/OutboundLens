# Open items of Features 0 to 9

Read once, on 2026-12-13, from the evidence of Features 0 to 9 and from the unticked items of their task lists and checklists (there were none). Each line below is an item that was still open, in the words of the file that records it, shortened, and the known issue in [known-issues.md](../../../docs/known-issues.md) that carries it.

A check can tell that a line here has no known issue. It cannot find an item nobody recorded.

## Files read

- `specs/001-repo-extension-foundation/evidence/clean-checkout.md`
- `specs/001-repo-extension-foundation/evidence/governance-gates.md`
- `specs/001-repo-extension-foundation/evidence/provisioning.md`
- `specs/001-repo-extension-foundation/evidence/security-review.md`
- `specs/001-repo-extension-foundation/evidence/success-criteria.md`
- `specs/001-repo-extension-foundation/evidence/walking-skeleton.md`
- `specs/002-config-discovery/evidence/validation.md`
- `specs/003-source-code-discovery/evidence/validation.md`
- `specs/004-application-attribution/evidence/validation.md`
- `specs/005-dependency-classification/evidence/validation.md`
- `specs/006-dependency-graph/evidence/performance.md`
- `specs/006-dependency-graph/evidence/validation.md`
- `specs/007-dependency-inspector/evidence/performance.md`
- `specs/007-dependency-inspector/evidence/validation.md`
- `specs/008-search-filters-usability/evidence/performance.md`
- `specs/008-search-filters-usability/evidence/validation.md`
- `specs/009-analysis-lifecycle-resilience/evidence/performance.md`
- `specs/009-analysis-lifecycle-resilience/evidence/validation.md`
- `specs/010-webview-hardening/evidence/a11y-tree-walk.md`
- `specs/010-webview-hardening/evidence/findings.md`
- `specs/010-webview-hardening/evidence/hardening-report.md`
- `specs/010-webview-hardening/evidence/performance.md`
- `specs/010-webview-hardening/evidence/screen-reader-script.md`
- `specs/010-webview-hardening/evidence/validation.md`
- `specs/010-webview-hardening/evidence/weakening-drill.md`
- `specs/001-repo-extension-foundation/spec.md`

## Open items

- F0 exception: GHSA-73rr-hh4g-fpgx, low: denial of service in `diff` (jsdiff), approved, review date 2027-03-08 — [security review](../../001-repo-extension-foundation/evidence/security-review.md) → KI-017
- F0 not-verified: the ruleset's `deletion` rule is confirmed by `verify:github` rather than observed — [governance gates](../../001-repo-extension-foundation/evidence/governance-gates.md) → KI-018
- F0 finding: The extension MUST be disabled in untrusted (Restricted Mode) workspaces and in virtual workspaces — [specification FR-023c](../../001-repo-extension-foundation/spec.md) → KI-014
- F2 finding: its extension host exited with code 134. Which extension, if any, caused the exit was not identified — [validation](../../003-source-code-discovery/evidence/validation.md) → KI-012
- F2 finding: It is a heuristic: input constructed to hide nesting from it could still make a scan fail — [validation](../../003-source-code-discovery/evidence/validation.md) → KI-011
- F3 not-verified: Not covered: a screen reader — [validation](../../004-application-attribution/evidence/validation.md) → KI-001
- F4 not-done: Checks by hand: Not run. They need a person looking at the panel — [validation](../../005-dependency-classification/evidence/validation.md) → KI-009
- F4 finding: The likely cause is a wall-clock timeout firing in a suspended scan, but this was not proven — [validation](../../005-dependency-classification/evidence/validation.md) → KI-013
- F5 not-done: The maintainer accepted this run in place of their own check — [validation](../../006-dependency-graph/evidence/validation.md) → KI-008
- F5 not-done: The attribution fixture was not tried by hand in VS Code — [validation](../../006-dependency-graph/evidence/validation.md) → KI-008
- F7 not-done: Rows 5, 11, 15, 17, 19, 20 and 21: Not run by hand — [validation](../../008-search-filters-usability/evidence/validation.md) → KI-009
- F7 not-verified: A screen reader was not run, real Tab presses were not driven, and greyscale was not viewed — [validation](../../008-search-filters-usability/evidence/validation.md) → KI-001
- F8 not-verified: Not run: a real screen reader — [validation](../../009-analysis-lifecycle-resilience/evidence/validation.md) → KI-001
- F8 not-done: typing in another file during a scan — [validation](../../009-analysis-lifecycle-resilience/evidence/validation.md) → KI-010
- F8 not-done: Row 19: SC-010 needs someone unfamiliar with the product to read `docs/analysis-lifecycle.md` — [validation](../../009-analysis-lifecycle-resilience/evidence/validation.md) → KI-016
- F9 not-verified: macOS — [hardening report](../../010-webview-hardening/evidence/hardening-report.md) → KI-015
- F9 not-verified: VS Code for the Web — [hardening report](../../010-webview-hardening/evidence/hardening-report.md) → KI-015
- F9 not-verified: What a real screen reader says — [hardening report](../../010-webview-hardening/evidence/hardening-report.md) → KI-001
- F9 not-done: A person reading the guide cold (SC-013) — [hardening report](../../010-webview-hardening/evidence/hardening-report.md) → KI-016
- F9 not-verified: macOS, and the editor's own zoom to 200% — [hardening report](../../010-webview-hardening/evidence/hardening-report.md) → KI-004
- F9 not-verified: Contrast of the editor's own chrome around the panel — [hardening report](../../010-webview-hardening/evidence/hardening-report.md) → KI-004
- F9 not-verified: Other screen readers and versions — [hardening report](../../010-webview-hardening/evidence/hardening-report.md) → KI-001
- F9 not-verified: Forced colours (Windows contrast themes): the four built-in themes were used — [validation](../../010-webview-hardening/evidence/validation.md) → KI-004
- F9 finding: The dark theme's button text has the thinnest margin (4.53 to 1 against 4.5) — [hardening report](../../010-webview-hardening/evidence/hardening-report.md) → KI-005
- F9 finding: Step 6, a view switch is silent: check by ear — [accessibility tree walk](../../010-webview-hardening/evidence/a11y-tree-walk.md) → KI-002
- F9 finding: the sentence reads awkwardly after a cancelled scan — [accessibility tree walk](../../010-webview-hardening/evidence/a11y-tree-walk.md) → KI-003
- F9 finding: H-009: below a zoom of 0.5 nodes drop their text. Maintainer decision: keep as recorded — [findings H-009](../../010-webview-hardening/evidence/findings.md) → KI-006
- F9 finding: H-001: the graph library draws a link to `https://reactflow.dev/attribution` in the panel — [findings H-001](../../010-webview-hardening/evidence/findings.md) → KI-007

## Recorded as open, and closed since

These were open when they were written and were settled by later work, so they have no known issue.

- Feature 1: cancelling by hand was optional; automated tests cover cancelling.
- Feature 4: "CI has not run" and Feature 5: "Linux was not run locally"; the build and tests have since run on Linux in continuous integration for every merged change.
- Feature 6: the four problems of the first look in VS Code (names in the first view, high-contrast colours, faded nodes, look-alike descriptions) were fixed the same day.
- Feature 8: the 320 px width was not measured; Feature 9 measured reflow at 320 px and 200% text.
- Feature 9: finding H-008 (a large graph held the panel without saying so) and H-010 were fixed.

## Sign-off

The maintainer signs when they have read this file and accept it as complete, replacing the two placeholders.

Signed complete: huzaifa, 2026-12-13
