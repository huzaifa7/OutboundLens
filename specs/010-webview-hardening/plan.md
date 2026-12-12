# Implementation Plan: Webview Security, Accessibility and Performance Hardening

**Branch**: `010-webview-hardening` | **Date**: 2026-12-12 | **Spec**: [spec.md](spec.md)

**Input**: Feature specification from `/specs/010-webview-hardening/spec.md`

## Summary

The panel already has a content policy, a message allow-list with schema checking in both directions, plain-text rendering through React, masking, keyboard use and four-theme support, each built and tested in Features 0 to 8. This feature audits them together and closes what the audit finds:

- **Audit first.** An inventory of every place untrusted text is shown and every message type, each tied to a test, kept honest by a drift test that fails when a new message type or text sink has no entry (spec FR-025, SC-011).
- **A security suite** (`tests/security/`) that runs with `npm test`: a hostile-string corpus pushed through every view, the inspector, the status and the spoken text; messages mutated from the valid examples in both directions; the policy and resource limits pinned exactly; planted canaries searched for across everything produced.
- **Gaps already found** in the first read of the code, to be closed in this feature: no ceiling on the size of a message from the panel (FR-004), no guard for reduced motion (FR-018) and no forced-colours check (SC-006), the minimum supported VS Code version is never run (FR-029), the second-party code shipped in the panel has no recorded list or vulnerability result (FR-025A), and no accessibility check covers every view and state (FR-015).
- **Accessibility checks without a new dependency**: a small in-repo checker over the view and state matrix in the unit environment, contrast and reflow measured from computed styles in a real browser under captured theme values, and a written script for the maintainer's manual screen-reader pass (FR-031).
- **Final performance limits** measured on small, medium and large fixtures by extending the existing measuring script, with a check mode that fails outside a limit (FR-021).

No change to what the graph shows, what a scan finds or what the analyzer sends (FR-027). The host and panel protocol stays at 1.8; no schema field is added.

## Technical Context

**Language/Version**: TypeScript 5 (extension host, Webview, tests); C# / .NET 10 is untouched

**Primary Dependencies**: Existing only: React 19, `@xyflow/react` 13.1.0, Ajv-generated validators, Vitest, Testing Library, jsdom. No new dependency (research R6 explains why the usual accessibility checker is not added)

**Storage**: None. The captured theme values are small JSON test fixtures; the report is a Markdown file

**Testing**: Vitest (new `security` project plus extensions to the webview and extension units), VS Code integration and end-to-end tests, a headless Chromium-based browser through the existing measuring script, one manual screen-reader pass by the maintainer

**Target Platform**: VS Code 1.149 (the declared minimum) and the current stable release, on Windows and Linux. macOS and the web editor are not verified (spec FR-030)

**Project Type**: VS Code extension with a local .NET analyzer and a Webview

**Performance Goals**: Small: drawn within 1 s, interactions within 100 ms. Medium: 2 s and 200 ms. Large (1,000 dependencies): drawn within 2 s, interactions within 500 ms, checking the results message on both sides within 200 ms. 5,000 dependencies measured and recorded, no graph limit, no editor freeze (SC-007 to SC-009, FR-023)

**Constraints**: Security controls are never weakened to pass a test; no remote or inline script; nothing about the repository leaves the machine; the report records what was not checked

**Scale/Scope**: About 12 message kinds, about 10 places untrusted text is shown, 4 themes, 3 fixture sizes plus one stress size, 2 VS Code versions on 2 operating systems

## Constitution Check

| Principle | Check | Before research | After design |
| --- | --- | --- | --- |
| I — Product integrity | No node, relationship or result changes (FR-027). | Pass | Pass |
| II — Evidence-based analysis | Evidence is shown unchanged, as plain text; where display is shortened the full original stays available (FR-009). | Pass | Pass |
| III — Local-first privacy and security | Directly served. Controls are tightened, never loosened (R1 to R5). Reading of III for the new message-size ceiling and for the report: the report names no repository content. | Pass | Pass |
| IV — Architectural discipline | Trust boundaries stay where they are; every message is checked on receipt. The only product code change at a boundary is a size ceiling in the existing router. | Pass | Pass |
| V — Test-first engineering | The suite and the drift tests are written before the fixes; each gap has a failing test first (tasks order). | Pass | Pass |
| VI — Quality and operational excellence | Accessibility, themes, performance and vulnerability results are measured and recorded. No new dependency is added; the usual accessibility checker was considered and rejected on licence grounds (R6), the same reasoning as ELK.js in Feature 5. | Pass | Pass |
| VII — Specification and change governance | Follows the same process as Features 0 to 8; accepted exceptions carry risk, mitigation, owner and review date (FR-026). | Pass | Pass |

## Project Structure

### Documentation (this feature)

```text
specs/010-webview-hardening/
├── plan.md              # This file
├── research.md          # Phase 0: decisions R1 to R12
├── data-model.md        # Phase 1: audit record, corpus, baseline, report
├── quickstart.md        # Phase 1: how to run and judge everything
├── contracts/
│   ├── security-suite.md     # what each control's tests must prove, and the weakening drill
│   ├── message-limits.md     # the one new ceiling and the existing limits, both directions
│   └── hardening-report.md   # the structure of the one report
├── checklists/
│   └── requirements.md
├── evidence/            # written during implementation: report, performance, validation, screen-reader script
└── tasks.md             # Phase 2 (/speckit-tasks)
```

### Source Code (repository root)

```text
src/extension/src/panel/
├── message-router.ts        # + the size ceiling on messages from the panel (R3)
└── panel.ts                 # unchanged unless the audit finds a resource-root gap
src/webview/src/
├── styles.css               # + reduced-motion guard (R7)
└── (no other product change expected; any gap the audit finds is fixed where it is)
scripts/
├── measure-graph.ts         # + small size, 5,000 stress, message-check timing, --check mode, theme and forced-colours runs (R8)
└── third-party.ts           # NEW: lists shipped panel components with versions and licences (R10)
tests/
├── security/                # NEW Vitest project: the security suite (R1 to R5)
│   ├── inventory.test.ts        # drift: every message kind and text sink has an audit record
│   ├── hostile-corpus.ts        # the hostile strings
│   ├── render-hostile.test.tsx  # every view, inspector, status, notice, spoken text
│   ├── messages-both-ways.test.ts   # mutations of the valid examples, in both directions
│   ├── policy-and-resources.test.ts # policy exactness, resource roots, packaged file list
│   └── no-secrets.test.ts       # canaries and their pieces across everything produced
├── webview-unit/
│   └── a11y-matrix.test.tsx     # NEW: the in-repo checker over every view and state (R6)
├── fixtures/themes/             # NEW: four captured theme value sets (R6)
├── editor-support/harness.ts    # + canary-piece search helper
└── extension-e2e/               # + hostile-repository scan, policy violations, 0 expected
.github/workflows/ci.yml         # + minimum-version editor run (R9)
.vscode-test.mjs                 # + VS Code version from an environment variable
docs/
├── adr/0010-webview-hardening.md
└── security-and-accessibility.md   # the user guide (FR-028)
```

**Structure Decision**: The suite lives in its own `tests/security/` project so that it is one thing to run, to name in the report and to find weakened (spec FR-024). The measuring script already serves the built panel under the product's own policy, so it is extended instead of replaced. Product code changes are expected to be small and are listed above; anything else the audit finds is added to `tasks.md` as it is found.

## Order of work

1. Audit and inventory (R1), with the drift test and the failing cases it reveals.
2. Messages, both directions (R3), including the size ceiling.
3. Hostile rendering and secrets (R2, R5).
4. Policy, resources and packaging (R4).
5. Accessibility matrix and keyboard walk; reduced motion and forced colours (R6, R7).
6. Theme capture, contrast and reflow in the browser (R6).
7. Performance fixtures, limits and `--check` (R8).
8. Minimum VS Code version in CI (R9).
9. Third-party list and vulnerability result (R10).
10. Report, user guide, ADR, the weakening drill, the screen-reader script for the maintainer (R11, R12), then the maintainer's pass and the fixes it asks for.

## Complexity Tracking

| Item | Why it is needed | Simpler alternative rejected because |
| --- | --- | --- |
| A new `tests/security/` Vitest project | One suite, named in the report, that fails when a control weakens (FR-024, SC-010) | Spreading cases across existing files would leave no single thing to run and report |
| Captured theme values as JSON fixtures | Contrast and reflow can be measured automatically in a browser without opening VS Code each time | Measuring only by hand in VS Code (done in Feature 8) is not repeatable |
| A second editor run at VS Code 1.149 in CI | The declared minimum is otherwise never exercised (FR-029) | Trusting the `engines` field alone proves nothing |
