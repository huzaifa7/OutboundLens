---
description: "Task list for Feature 9: Webview security, accessibility and performance hardening"
---

# Tasks: Webview Security, Accessibility and Performance Hardening

**Input**: Design documents from `/specs/010-webview-hardening/`

**Prerequisites**: [plan.md](plan.md), [spec.md](spec.md), [research.md](research.md), [data-model.md](data-model.md), [contracts/](contracts/), [quickstart.md](quickstart.md)

**Tests**: Required. The constitution makes test-driven development mandatory. In every phase, write the tests first and see them fail where a gap exists before fixing it. A test that passes on first run is kept: it pins a control that is already right.

## Format: `[ID] [P?] [Story] Description`

- **[P]**: Can run in parallel with the other [P] tasks around it (different files, nothing unfinished needed)
- **[Story]**: US1 to US7 from spec.md

## Path abbreviations

| Short | Path |
|---|---|
| `WEB/` | `src/webview/src/` |
| `EXT/` | `src/extension/src/` |
| `ST/` | `tests/security/` |
| `WT/` | `tests/webview-unit/` |
| `ET/` | `tests/extension-unit/` |
| `SCT/` | `tests/scripts-unit/` |
| `SCR/` | `scripts/` |
| `EV/` | `specs/010-webview-hardening/evidence/` |
| `FIX/` | `tests/fixtures/` |

Entity and field names in the form `Audit record.kind` refer to the tables in [data-model.md](data-model.md).

**Findings.** Every gap a test shows is written to `EV/findings.md` as it is found (`H-001`, `H-002`, ...) with its severity, where it came from and its outcome, so the report (T040) is assembled and not remembered. A critical or high finding is fixed in this feature or recorded as an exception with risk, mitigation, owner and review date (spec FR-026).

---

## Phase 1: Setup

- [X] T001 Confirm you are on the git branch `010-webview-hardening` (created from `main` at the merge of PR #29), keeping the uncommitted `specs/010-webview-hardening/`; run `npm ci`, `npm run build` and `npm test` and confirm they pass before any change. If `webview-unit` times out under the full run, rerun it with `npx vitest run --project webview-unit --testTimeout=30000 --maxWorkers=2` (a known load effect on `graph-nodes.test.tsx`)
- [X] T002 Create the `security` test project: `ST/tsconfig.json` (copy of `WT/tsconfig.json`, also including `../../src/extension/src/panel/**/*.ts`, `../../src/extension/src/logging/**/*.ts` and `../../src/contracts/src/**/*.ts`), a reference to it in the root `tsconfig.json`, a `security` project in `vitest.config.ts` (`tests/security/**/*.test.{ts,tsx}`, environment `jsdom`, no retries), the script `test:security` in `package.json`, `test:security` added after `test:webview-unit` in the `test` list of `SCR/aggregate.ts`, and `tests/security/**` added to the ESLint scope that covers `tests/webview-unit/**` in `eslint.config.mjs`; add one trivial passing test to prove the wiring, then confirm `npm run test:security` and `npm run check` pass
- [X] T003 [P] Create `EV/findings.md` with the table of data-model.md `Finding` (id, severity, where, what, outcome) and the rule that no critical or high finding may lack an outcome

---

## Phase 2: Foundational (blocks all stories)

**Purpose**: The shared inputs the security tests are built from.

- [X] T004 [P] Write `ST/hostile-corpus.ts` holding the corpus of data-model.md `Hostile corpus` (`Hostile corpus.name`: `script-tag`, `event-handler`, `quote-break`, `script-address`, `placeholder`, `object-internals`, `bidi`, `zero-width`, `line-break`, `very-long`, `canary`; each with `Hostile corpus.value` and `Hostile corpus.mustNotAppearAs`), the canary entry built from the existing canary values of `tests/editor-support/harness.ts`; and `ST/generated-results.ts`, which builds a `ScanResultsPayload` (reusing the builders of `WT/view-fixtures.ts` and `WT/graph-fixture.ts`) in two forms of identical shape: every string field set from a corpus entry, and a benign twin
- [X] T005 [P] Write `ST/collect.ts`: one helper that gathers everything a run produces, for the no-secrets search of T018 and for other tests: every message in both directions (a spy on the router's input and on the panel's `postMessage`), every line of the log, every status, notice and diagnostic text, the remembered view, and error text from forced failures; add a self-test in `ST/collect.test.ts` that plants a string in each of those places and confirms the helper finds it

**Checkpoint**: `npm run test:security` passes and the corpus, its twin and the collector are ready.

---

## Phase 3: User Story 1 - Hostile repository content cannot run or reshape the panel (Priority: P1) 🎯 MVP

**Goal**: Every untrusted string is shown as plain text in every place, every message is checked on receipt in both directions, and the audit list cannot go stale.

**Independent Test**: Push the corpus through every view and message; nothing executes, no element is added, every mutant message is refused, and every message kind and text sink has a test.

### Tests for User Story 1

- [X] T006 [P] [US1] Write `ST/audit-records.ts` (the list of data-model.md `Audit record` entries: `Audit record.kind` is `text-sink` or `message`; `Audit record.direction` is `panel-to-host` or `host-to-panel` for messages; each with `source`, `madeSafeBy`, `provedBy` and `notChecked`, one per message `title` in `src/contracts/schemas/webview-message.schema.json` and one per place untrusted text is shown: graph nodes, graph lines and legend, list, review view, inspector, status and notice lines, spoken descriptions, filter and search text, workspace folder name, log) and `ST/inventory.test.ts`: fails if a message title in the schema has no record, if a record has an empty `Audit record.provedBy`, if a named test does not exist, or if a static scan of `WEB/` finds `dangerouslySetInnerHTML`, `innerHTML`, `outerHTML`, `insertAdjacentHTML`, `document.write`, `eval`, `new Function`, a string given to `setTimeout` or `setInterval`, `window.open`, or an assignment to `location`
- [X] T007 [P] [US1] Write `ST/render-hostile.test.tsx`: render every view (graph, list, review, inspector with evidence, status, scan notice, filter bar with hostile search text) and every state, from the hostile results and from the benign twin of T004; assert the set of tag names and attributes of the rendered tree is the same for both, no `script`, `img`, `a`, `iframe` or `style` element and no `on*` attribute comes from data, no corpus string appears as an attribute other than a text label the product sets, the spoken descriptions and live-region text contain the corpus as text, and where a string is shortened the full original is present (spec FR-007 to FR-009)
- [X] T008 [P] [US1] Write `ST/messages-both-ways.test.ts`: generate message mutants from every file in `src/contracts/examples/valid/` whose name starts `webview-message--` (data-model.md `Message mutant.change`: `drop-field`, `add-field`, `change-type`, `oversize-string`, `change-version`, `change-type-name`, `too-large`; `Message mutant.direction`; `Message mutant.expected`), send panel-to-host mutants to the router and host-to-panel mutants to the panel's checker (`WEB/bridge.ts`), and assert each is refused, no handler is called, no held state changes and the log line holds the type and reason only; also run the invalid examples named `webview-message--` through both sides; add stale, repeated and out-of-order cases (results for a scan that is no longer current, open-source for an id that is not held, saved views that point at nothing, a flood of the same valid message) and assert nothing is half applied; also send a message before the panel is ready and after it is closed and assert it is refused or ignored without error (spec FR-004 to FR-006); the `too-large` mutants start red until T010
- [X] T009 [P] [US1] Extend `ET/message-router.test.ts`: a message whose serialised size is over 1 MiB is refused with the new reason `too_large` before the schema check runs (the validator is not called), the log line holds the sanitised type and the reason and no payload, and a message just under the ceiling is still judged by the schema; starts red until T010

### Implementation for User Story 1

- [X] T010 [US1] In `EXT/panel/message-router.ts` add the ceiling of [contracts/message-limits.md](contracts/message-limits.md): 1 MiB of serialised text, checked before the schema, with `too_large` added to `RejectionReason`; update the logger's rejected-message description if it types the reason (`EXT/logging/logger.ts`); confirm T008 and T009 pass
- [X] T011 [P] [US1] In `eslint.config.mjs` add restricted syntax for `src/webview/**`: `dangerouslySetInnerHTML`, the `innerHTML`, `outerHTML` and `insertAdjacentHTML` properties, `document.write`, `eval`, `new Function`, string arguments to timers, `window.open` and assignments to `location`; confirm `npm run lint` fails on a temporary sample file with each, then remove it
- [X] T012 [US1] Fix whatever T006 to T008 show missing, in `WEB/` or `EXT/` where the gap is, each with its test, and write each gap to `EV/findings.md`; if all pass, record that the first read found no sink and no gap beyond T010

**Checkpoint**: Hostile content is inert in every place, every mutant is refused, and a new message or sink without a test fails the suite.

---

## Phase 4: User Story 2 - The page itself is locked down (Priority: P1)

**Goal**: The policy, the resource root and the package are pinned exactly and shown to hold in a real browser.

**Independent Test**: Load the built panel under the real policy with the hostile corpus and see zero violations; weaken the policy and see the test fail.

### Tests for User Story 2

- [X] T013 [P] [US2] Write `ST/policy-and-resources.test.ts`: each directive of `buildContentSecurityPolicy` equals its expected value exactly and nothing else is present (default none; script by nonce only; style, image and font from the product's own source only; base and form none; no network, frame or inline allowance); two renders have different nonces; the rendered page has no inline script body, no event-handler attribute and no remote address; the panel's `localResourceRoots` (using the fake editor API of `ET/`) is the one built-assets folder and nothing wider
- [X] T014 [P] [US2] Extend `SCR/package-verify.ts` and `SCT/package-verify.test.ts`: the packaged extension holds the built panel files only (no source map, no source file, no `.ts`) and the panel root holds nothing beyond `main.js`, `main.css` and `main.js.LEGAL.txt`
- [X] T015 [P] [US2] In `SCR/measure-graph.ts` add `--hostile`: serve the built panel under the product's policy, send the hostile results of `ST/generated-results.ts`, open each view and the inspector, and fail if any policy violation is reported, if any corpus script ran (the corpus sets a flag on `window` if it does), or if an element the product did not draw appears; print one line per view
- [X] T016 [P] [US2] Add `FIX/hostile/` (a small repository whose settings keys and values, source strings, project names and comments carry corpus strings that are legal in file contents; file and folder names use the characters the operating systems allow) and an end-to-end case in `tests/extension-e2e/walking-skeleton.test.ts`: scan it in real VS Code, confirm the scan finishes, the panel still answers a ping, the held results hold the strings as text, and the log holds no payload; also cover a panel hidden, shown, reloaded or duplicated during a scan, and names equal to a command or message type (spec edge cases)

### Implementation for User Story 2

- [X] T017 [US2] Fix whatever T013 to T016 show missing (`EXT/panel/csp.ts`, `EXT/panel/panel.ts`, `SCR/package-vsix.ts`), never by loosening a control, each with its test, and write each gap to `EV/findings.md`

**Checkpoint**: The policy and resources are pinned, the package is clean, and the real panel shows zero violations.

---

## Phase 5: User Story 3 - No secret reaches anywhere it should not (Priority: P1)

**Goal**: No canary, nor any piece of one, appears in anything shown, sent, logged, held or written.

**Independent Test**: Run success, failure, cancel, retry and change-during-scan on a canary-planted fixture and search everything produced.

### Tests for User Story 3

- [X] T018 [P] [US3] Write `ST/no-secrets.test.ts` using `ST/collect.ts`: plant canaries in settings, connection strings, addresses, source literals, file names and diagnostics; run success, failure, cancel, retry and a change during a scan (the real `ScanController` with a fake analyzer, as in `ET/scan-controller.test.ts`, and the router and logger); search the collected text for each canary and for every run of eight or more characters inside it; also assert nothing is written to disk and the remembered view holds no canary (spec FR-010 to FR-012)
- [X] T019 [P] [US3] Add to `tests/editor-support/harness.ts` a helper that searches a text for a canary and its pieces, and use it in the end-to-end cases of `tests/extension-e2e/walking-skeleton.test.ts` (replacing whole-canary checks with the helper)
- [X] T020 [P] [US3] Write `ST/no-egress.test.ts`: statically scan every file under `EXT/` and `WEB/` and fail on a `fetch`, `XMLHttpRequest`, `WebSocket`, `sendBeacon`, `http`, `https`, `net` or `dns` import or call, or on any telemetry module; also pin `src/extension/package.json`: `activationEvents` is empty, `capabilities.untrustedWorkspaces` is as declared, and `contributes` lists only the documented commands and views (spec FR-012, FR-013)

### Implementation for User Story 3

- [X] T021 [US3] Fix whatever T018 to T020 show missing, in `EXT/` or the analyzer's masking if the gap is there, each with its test, and write each gap to `EV/findings.md`; if all pass, record that no leak was found

**Checkpoint**: Across every scenario, no secret, whole or in part, appears anywhere.

---

## Phase 6: User Story 4 - Everything core can be done by keyboard and screen reader (Priority: P1)

**Goal**: Every workflow is reachable by keyboard, every control and state is named, changes are announced once, and the maintainer has a script for the manual screen-reader pass.

**Independent Test**: The structural checker and the keyboard walk pass over every view and state, and the checker is shown to catch planted faults.

### Tests for User Story 4

- [X] T022 [P] [US4] Write `WT/a11y-checker.ts` (rules of research R6: accessible name and role on every control and region from a fixed list; headings in order; unique ids; every `aria-*` reference resolves; exactly one live region announces a change, once) and `WT/a11y-checker.test.ts`, which plants each fault (an unnamed button, a skipped heading, a duplicate id, a dangling reference, two live regions announcing one change) and confirms the checker reports it, so the checker cannot pass vacuously
- [X] T023 [P] [US4] Write `WT/a11y-matrix.test.tsx`: run the checker over every view crossed with every state (empty, scanning, complete, partial, failed, cancelled, out of date, filtered to nothing), and assert focus goes to a named place after each change that could lose it (a selection hidden by a filter, the Cancel button disappearing, a view being switched), and assert that category, status and confidence each have a text or shape equivalent in the DOM (spec FR-015, FR-016, FR-017)
- [X] T024 [P] [US4] Write `WT/keyboard-walk.test.tsx`: with user-event, carry out each workflow of spec FR-014 by keyboard alone (start and cancel a scan, read the state and notices, switch views, move through and select nodes, filter and search, open the inspector, read evidence, open a file, return, reach the legend and help text); assert each step is reachable in a sensible order, nothing traps focus, and every focusable class has a visible focus rule in `WEB/styles.css`
- [X] T025 [P] [US4] Write `WT/reduced-motion.test.tsx` as a static check of `WEB/styles.css` and the rendered tree: the stylesheet has a `prefers-reduced-motion: reduce` block that sets `animation` and `transition` to none for everything, no `animation` or `transition` is declared outside that block, no edge is rendered as animated, and the fit-to-view call has no duration (spec FR-018); starts red until T026

### Implementation for User Story 4

- [X] T026 [US4] Add the reduced-motion block to `WEB/styles.css`, and fix whatever T022 to T024 show missing in `WEB/`, each with its test, writing each gap to `EV/findings.md`; confirm T025 passes
- [X] T027 [P] [US4] Write `EV/screen-reader-script.md` for the maintainer's pass (research R12): the setup (screen reader and version, VS Code version, theme), then numbered steps over the workflows of spec FR-014 and the states of FR-015, each with what should be heard, a blank for what was heard and a pass or fail, and a line at the end for anything that could not be done

**Checkpoint**: The structural checks and the keyboard walk pass, reduced motion is honoured, and the maintainer has a script.

---

## Phase 7: User Story 5 - It reads well in every theme and at every size (Priority: P1)

**Goal**: Contrast, focus marks and reflow are measured automatically in four themes, and forced colours keep the graph distinguishable.

**Independent Test**: The browser run reports every text at 4.5 to 1 or better (3 to 1 for large text and for marks) in four themes and no overflow at 320 px and 200% text.

### Tests for User Story 5

- [X] T028 [P] [US5] Write `WT/theme-values.test.ts`: every colour in `WEB/styles.css` comes from a `--vscode-*` variable, `color-mix`, `currentColor`, `inherit` or `transparent`, never a literal, so a theme change needs no reload (spec FR-020)
- [X] T029 [P] [US5] Write `SCR/lib/contrast.ts` (the WCAG relative-luminance contrast ratio and the alpha compositing used to find the colour behind an element) and `SCT/contrast.test.ts` with known pairs (black on white 21, the published mid-grey cases, a half-transparent border over two backgrounds)

### Implementation for User Story 5

- [X] T030 [US5] Write `SCR/capture-themes.mjs`: start the test VS Code with each of light, dark, high-contrast dark and high-contrast light through its debugging port (as Feature 8's check did), read the values of every `--vscode-*` variable the stylesheet uses, and write `FIX/themes/light.json`, `dark.json`, `high-contrast-dark.json` and `high-contrast-light.json` (`Theme capture.theme`, `Theme capture.capturedFrom`, `Theme capture.variables`); add `SCT/theme-captures.test.ts`, which fails if the stylesheet uses a variable no capture holds; run the script once and commit the four files
- [X] T031 [US5] In `SCR/measure-graph.ts` add the theme runs: apply each capture to the built panel, compute the contrast of every text, border, focus mark, selection and meaningful mark from computed styles with `SCR/lib/contrast.ts` (text 4.5 to 1, large text 3 to 1, marks 3 to 1), check the 320 px and 200% text cases for overflow outside the graph, and run forced-colours emulation to confirm nodes, lines, selection and the legend stay distinguishable by border, line style and text; run the `--hostile` check of T015 in each of the four themes and fail on any violation (spec SC-003); `--check` fails and names the element and the colour pair
- [X] T032 [US5] Fix whatever T031 shows (colour variables, borders, focus rules in `WEB/styles.css`; markers added where only fill carried the meaning), each with its test, writing each gap to `EV/findings.md`, and confirm `node SCR/measure-graph.ts --check` reports contrast and reflow clean

**Checkpoint**: Contrast and reflow pass in four themes, and forced colours keep the graph readable.

---

## Phase 8: User Story 6 - It stays fast on a large repository (Priority: P2)

**Goal**: Final limits are measured on small, medium and large fixtures and enforced by a check; the 5,000-dependency case is recorded.

**Independent Test**: `node scripts/measure-graph.ts --check` exits 0 on this machine and fails when a figure is pushed over a limit.

### Tests for User Story 6

- [X] T033 [P] [US6] Write `SCR/lib/perf-check.ts` (the limits of spec SC-007 to SC-009, and a pure function that takes figures and returns what exceeds a limit, using the worst of the repeated runs) and `SCT/perf-check.test.ts`: figures inside the limits pass, one worst figure over a limit fails and is named, and the stress size never fails (data-model.md `Performance baseline.size`: `small`, `medium`, `large`, `stress-5000`; `Performance baseline.measure`; `Performance baseline.limit`)

### Implementation for User Story 6

- [X] T034 [US6] In `SCR/measure-graph.ts` add the small size (about 20 nodes) beside the existing 200-node and 1,000-dependency sizes and a 5,000-dependency stress size; add the timing of `validateWebviewMessage` on the results message of each size on both sides; record the longest main-thread task seen during the stress run; add `--check`, which uses `SCR/lib/perf-check.ts` and exits non-zero outside a limit; print the machine, date and method with the table
- [X] T035 [US6] Run `npm run build` then `node SCR/measure-graph.ts --check` and record the whole table, with the machine, date and method, in `EV/performance.md`, including the 5,000-dependency figures and whether the editor froze (spec FR-023, SC-009)
- [X] T036 [US6] If a limit is missed or the stress run freezes the page, fix the cause in `WEB/` (never the limit), with a test, writing the finding to `EV/findings.md`; if all pass, record that nothing was changed for speed

**Checkpoint**: Every limit passes, the figures are recorded, and a regression is caught by `--check`.

---

## Phase 9: User Story 7 - One security suite and one report to judge a release by (Priority: P2)

**Goal**: The suite is shown to fail when a control is weakened, the minimum VS Code version is exercised in CI, the shipped components are listed, and one report records everything.

**Independent Test**: Weaken each control in a throwaway copy and see a named test fail; read the report and find every audit record, finding, measurement and gap.

- [X] T037 [P] [US7] Write `SCR/third-party.ts`, which reads `src/extension/dist/webview/main.js.LEGAL.txt` and each component's `package.json` and prints a table of every component shipped in the panel (name, version, licence), and `SCT/third-party.test.ts` with a sample legal file and package files
- [X] T038 [P] [US7] Make `.vscode-test.mjs` read the VS Code version from `OUTBOUNDLENS_VSCODE_VERSION` (default `stable`); add an `editor-minimum` job to `.github/workflows/ci.yml` on `ubuntu-latest` (under `xvfb-run`) and `windows-latest` that sets it to `1.149.0` and runs `npm run build && node tests/build-editor-tests.mjs`, then `vscode-test --label extension-integration` and `--label extension-navigation` separately (not `npm run test:extension-integration`, which also runs the lifecycle suite), then `npm run test:extension-e2e`, copying the pinned action versions the existing `build-test` job uses; add it to the jobs `ci-required` waits for, and note the new required check in `docs/repository-governance.md`; add `SCT/minimum-version.test.ts`, which reads `engines.vscode` in `src/extension/package.json` and the version in the workflow and fails if they differ
- [X] T039 [US7] Run the weakening drill of [contracts/security-suite.md](contracts/security-suite.md) in a throwaway copy of the repository (each weakening in turn, then `npx vitest run --project security`), record which test failed for each in `EV/weakening-drill.md`, and add a test for any control where nothing failed; discard the copy
- [X] T040 [US7] Write `SCR/audit-table.ts`, which prints the table of `ST/audit-records.ts`, and write `EV/hardening-report.md` as set out in [contracts/hardening-report.md](contracts/hardening-report.md), from the audit table, `EV/findings.md` (`Finding.severity`, `Finding.outcome`), `EV/weakening-drill.md`, `EV/performance.md`, the contrast figures of T031, `SCR/third-party.ts` and `npm audit --omit=dev --audit-level=high`; the verdict lines wait for T045
- [X] T041 [P] [US7] Write `docs/security-and-accessibility.md` (what the product protects, what it never does with repository content, how to use it by keyboard, the supported environments (VS Code 1.149 and the current stable version on Windows and Linux) and the ones not verified (macOS, the web editor)), and link it from `README.md` and the docs index (spec FR-028, SC-013)
- [X] T042 [P] [US7] Write `docs/adr/0010-webview-hardening.md`: audit as tests with a drift check, the size ceiling and why none on host-to-panel, no `axe-core` (licence MPL-2.0 off the allow-list, same reasoning as ELK.js in ADR 0006) with the structural checker in its place, the performance check run by hand and not in required CI, the minimum-version CI job, the weakening drill as the proof the suite can fail, and the maintainer-run screen-reader pass

**Checkpoint**: The suite is shown to fail when weakened, CI exercises the minimum version, and the report and guide exist.

---

## Phase 10: Polish & cross-cutting

- [X] T043 Run `npm run check`, `npm test`, `npm run package` and `npm run package:verify`; confirm no new warnings, no new dependency (`git diff` of every `package.json` and of `package-lock.json` shows scripts only), and that `EXT/panel/csp.ts` is unchanged or changed only by a test-first fix recorded in the findings
- [X] T044 Try it in real VS Code in the four themes, as in Feature 8: scan `FIX/hostile/` and a canary fixture, use every view, the inspector and the filters, and check contrast, focus marks, 320 px and 200% text; read `docs/security-and-accessibility.md` as a newcomer and confirm it says what the product protects, that it sends nothing out, and how to use it by keyboard (spec SC-013); record each result, and anything not run, in `EV/validation.md`
- [X] T045 Hand `EV/screen-reader-script.md` to the maintainer for the manual pass with a real screen reader; record the returned sheet in the report; for each failure fix it with a test or record an exception, and repeat the affected steps. This task is complete only when the sheet is returned and every failure on it has an outcome (spec FR-031); it cannot be done without the maintainer
- [X] T046 Draft the update to the Notion "OutboundLens Architecture" page for the hardening (the audit-as-tests approach, the message size ceiling, the minimum-version check, the supported environments), show it to the maintainer and write it once they approve; the feature is not finished until the page is updated
- [X] T047 Fill in the verdict lines of `EV/hardening-report.md`, confirm no critical or high finding is open (spec SC-011), tick the checklist in `checklists/requirements.md`, and confirm the report, guide and ADR agree with what was built

---

## Dependencies & Execution Order

```text
Setup (T001–T003)
  └─ Foundational (T004, T005)
       └─ US1 (T006–T012)      the MVP
            ├─ US2 (T013–T017)
            ├─ US3 (T018–T021)   needs T005
            ├─ US4 (T022–T027)
            └─ US5 (T028–T032)   needs T015 for the browser harness shape
                 └─ US6 (T033–T036)   shares SCR/measure-graph.ts with T015, T031
                      └─ US7 (T037–T042)
                           └─ Polish (T043–T047)
```

- **US1** is the MVP: the audit, the hostile-content and message tests, and the size ceiling.
- **US2 to US5** are independent of each other except that T015, T031 and T034 all edit `SCR/measure-graph.ts`, so those three are done one after another.
- **US6** needs the browser harness of T015 and T031.
- **US7** needs the findings from every earlier story for the report (T040).
- **T045** needs the maintainer and gates sign-off; T046 needs their approval.
- Tests of a phase are written together, before their implementation tasks.

## Parallel Examples

**Foundational**: T004 and T005 together.

**US1**: T006, T007, T008, T009 and T011 together, then T010, then T012.

**US2**: T013, T014, T015, T016.

**US3**: T018, T019 and T020, then T021.

**US4**: T022, T023, T024, T025 and T027 (T023 to T025 read the checker of T022 or stand alone), then T026.

**US5**: T028 and T029.

**US7**: T037, T038, T041 and T042.

## Implementation Strategy

1. **MVP**: Setup, Foundational and User Story 1. Stop and check: every message kind and text sink has a test, hostile text is inert everywhere, and every malformed message is refused.
2. Add User Story 2 (the page and the package), then User Story 3 (secrets), each closing the gaps it shows.
3. Add User Story 4 (keyboard and screen reader preparation) and User Story 5 (themes and sizes).
4. Add User Story 6 (performance limits), then User Story 7 (weakening drill, minimum-version CI, third-party list, report, guide, ADR).
5. Polish: the full checks, the hand check in four themes, the maintainer's screen-reader pass, the Notion update, and the verdicts.

Each checkpoint leaves a working extension. Commit only when the maintainer asks.
