---
description: "Task list for Feature 8: analysis lifecycle, refresh and resilience"
---

# Tasks: Analysis Lifecycle, Refresh and Resilience

**Input**: Design documents from `/specs/009-analysis-lifecycle-resilience/`

**Prerequisites**: [plan.md](plan.md), [spec.md](spec.md), [research.md](research.md), [data-model.md](data-model.md), [contracts/](contracts/), [quickstart.md](quickstart.md)

**Tests**: Required. The constitution makes test-driven development mandatory. In every phase, write the tests first and see them fail before implementing.

## Format: `[ID] [P?] [Story] Description`

- **[P]**: Can run in parallel with the other [P] tasks around it (different files, nothing unfinished needed)
- **[Story]**: US1 to US5 from spec.md

## Path abbreviations

| Short | Path |
|---|---|
| `WEB/` | `src/webview/src/` |
| `EXT/` | `src/extension/src/` |
| `SCHEMA/` | `src/contracts/schemas/` |
| `CORE/` | `src/analyzer/src/OutboundLens.Analyzer.Core/` |
| `CFG/` | `src/analyzer/src/OutboundLens.Analyzer.Configuration/` |
| `WT/` | `tests/webview-unit/` |
| `ET/` | `tests/extension-unit/` |
| `IT/` | `tests/extension-integration/` |
| `UT/` | `tests/analyzer-unit/OutboundLens.Analyzer.UnitTests/` |

In data-model.md, `Results age.resultsAt` and `Out-of-date mark.outOfDate` are the two fields of the Results age and Out-of-date mark tables. In [contracts/scan-status.md](contracts/scan-status.md) they are the two optional fields added to the scan status.

---

## Phase 1: Setup

- [X] T001 Confirm you are on the git branch `009-analysis-lifecycle-resilience` (created from `main` at the merge of PR #28), keeping the uncommitted `specs/009-analysis-lifecycle-resilience/`; run `npm ci`, `npm run build` and `npm test` and confirm they pass before any change

---

## Phase 2: Foundational (blocks all stories)

**Purpose**: Protocol 1.8, and the pieces every story is tested with.

- [X] T002 [P] Add valid examples to `src/contracts/examples/valid/` (a scan status with neither field; `resultsAt` alone; both; with `showingEarlierResults`) and invalid ones to `src/contracts/examples/invalid/` (`outOfDate: false`; `resultsAt` that is not a date-time; a number for `resultsAt`; an unknown property), per [contracts/scan-status.md](contracts/scan-status.md)
- [X] T003 [P] Extend `ET/contracts.test.ts` so the examples of T002 are accepted or rejected as stated, and every test that names the protocol version expects 1.8; these start red until T004
- [X] T004 In `SCHEMA/webview-message.schema.json` add the optional `ScanStatusPayload.resultsAt` (data-model.md `Results age.resultsAt`: ISO 8601 date-time in UTC) and `ScanStatusPayload.outOfDate` (data-model.md `Out-of-date mark.outOfDate`: only ever `true`), no other change; run `npm run contracts:generate`; set protocol 1.8 in `src/contracts/src/index.ts` and `CORE/Protocol/ProtocolVersions.cs`; update every test that names the version (`ET/contracts.test.ts`, `ET/host-session.test.ts`, `ET/message-router.test.ts`, `UT/ScanProtocolTests.cs`, `UT/RequestDispatcherTests.cs` and the test-side analyzer runner); run `npm run contracts:check`
- [X] T005 [P] Add to `EXT/test-api.ts` (and `OutboundLensTestApi`) the process id of the running analyzer, and no more (`scanStatus()` already exists): pass the id from `EXT/analyzer/analyzer-client.ts` (which holds the child process) through `EXT/scan/scan-controller.ts` to the test API; read-only, test builds only, as the existing members are, and never logged or sent to the Webview
- [X] T006 [P] Build a large generated fixture for lifecycle tests in `tests/fixtures/lifecycle/` (a script in `tests/fixtures/lifecycle/generate.mjs` that writes 50 projects of 25 small C# files each, with a project file and a settings file per project (1,350 files), into a folder, so that a scan lasts about 10 seconds (measured at 9 to 34 s on the development machine), plus a small README); record its size in the file, so that "large repository" in SC-003 names it

**Checkpoint**: Protocol 1.8 builds and every existing test passes.

---

## Phase 3: User Story 1 - Know whether what I am looking at is current (Priority: P1) 🎯 MVP

**Goal**: The view says when the results were produced, says they may be out of date after a relevant change without starting a scan, and keeps and labels earlier results after a failed or cancelled refresh.

**Independent Test**: Scan a fixture, change a file in it, and confirm the notice appears and no scan starts; scan again and confirm it goes; make a refresh fail and one be cancelled and confirm the earlier results stay, labelled with their time.

### Tests for User Story 1

- [X] T007 [P] [US1] Write `ET/change-filter.test.ts` for the pure filter of research R3: counts `appsettings.json`, `appsettings.Production.json`, `web.config`, `app.config`, `*.cs`, `*.csproj`, `*.fsproj`, `*.vbproj` and `Directory.Build.props`; drops any path with a directory named `bin`, `obj`, `publish`, `artifacts`, `TestResults`, `node_modules`, `packages`, `vendor`, `.git`, `.vs`, `.vscode` or `.idea` in any letter case; drops names ending `.g.cs`, `.g.i.cs`, `.generated.cs` and `.designer.cs`; counts a file Git ignores; handles both slash styles and a drive letter; and has a drift test that reads the excluded folder names and generated suffixes out of `CFG/Files/WorkspaceWalker.cs` (its tests are `UT/Configuration/WorkspaceWalkerTests.cs`) and compares them with the host's lists (FR-025, SC-007)
- [X] T008 [P] [US1] Extend `ET/scan-controller.test.ts`: `resultsAt` is set when a scan replaces the held results and is unchanged when a failed or cancelled scan keeps earlier ones; `markOutOfDate()` republishes the status once with `outOfDate`, and not again while it stays set; a replacing scan clears it; a change reported while a scan runs sets it again when that scan ends; a failed or cancelled scan keeps it; the status carries the earlier-results flag with the earlier `resultsAt`; with nothing earlier and a failure or cancel the status carries no results and no `resultsAt`; a panel that opens later is sent the same `resultsAt` and `outOfDate`; the last folder closed clears results, age and mark (FR-006 to FR-008, FR-012, FR-024)
- [X] T009 [P] [US1] Write `ET/workspace-changes.test.ts` with a fake file system watcher and fake workspace folders: one watcher per folder on the glob of kinds only; many events within a moment produce one `markOutOfDate()`; events the filter drops produce none; adding or removing a folder marks out of date and rebuilds the watchers; the watchers are disposed with the extension; no path is passed to the logger and none is kept (a logger spy sees only the message type) (FR-003, FR-024, SC-009)
- [X] T010 [P] [US1] Write `WT/scan-age.test.tsx`: the scan status shows "Results from a scan at …" with the time, and the date as well when not today; earlier results show "Showing the results of an earlier scan, from …"; the notice reads as in [contracts/refresh-notice.md](contracts/refresh-notice.md) and stays visible while true; the status says failed or cancelled with nothing earlier and never draws an empty graph or list as "nothing found"; the live region announces the notice once per change and does not move focus; text is plain React text (FR-006 to FR-008, FR-021)

### Implementation for User Story 1

- [X] T011 [US1] Create `EXT/scan/change-filter.ts` and implement the pure filter of research R3, exporting the file kinds, the watcher glob and the excluded names (T007 green)
- [X] T012 [US1] In `EXT/scan/scan-controller.ts` hold `resultsAt` (data-model.md `Results age.resultsAt`) and `outOfDate` (data-model.md `Out-of-date mark.outOfDate`) with the results; set the time when a scan replaces the held results; add `markOutOfDate()` with the rules of research R4; send both in the status; keep them when results are held as earlier; clear all three when the last folder closes (T008 green)
- [X] T013 [US1] Write `EXT/scan/workspace-changes.ts`: one watcher per workspace folder on the glob from T011, events run through the filter and coalesced (a debounce of about 1 s, so that SC-007's 5 s holds), `onDidChangeWorkspaceFolders` marks out of date and rebuilds the watchers, a change during a scan is reported to the controller, disposable, nothing logged or kept about paths (T009 green)
- [X] T014 [US1] In `EXT/extension.ts` start the watching when the extension activates and add its disposable to the subscriptions
- [X] T015 [US1] In `WEB/results/scan-state.ts` and `WEB/App.tsx` add the age line, the earlier-results line with its time (using `Intl.DateTimeFormat`, research R8), the notice and its polite announcement; style only with VS Code theme variables, in the existing status area (T010 green)

**Checkpoint**: A developer sees when results are from and gets the notice after a relevant change; nothing starts a scan.

---

## Phase 4: User Story 2 - Refresh on my terms (Priority: P1)

**Goal**: A scan is started only by the developer, shows progress and a worded outcome, joins a running scan, and can be started again after any failure; the policy is written down.

**Independent Test**: Start a scan, ask for another while it runs, let it end, make one fail, start again, and read the guide for when a scan happens.

### Tests for User Story 2

- [X] T016 [P] [US2] Extend `ET/scan-controller.test.ts`: a second `start()` while running returns the running scan and starts no second analyzer; after each of failed, cancelled, stalled and analyzer-stopped the next `start()` runs a new scan that can complete; each ended scan has a worded state; no scan is ever started by a file change or a folder change, only by `start()` (FR-001, FR-003 to FR-005, FR-009)
- [X] T017 [P] [US2] Extend `WT/scan-age.test.tsx` (or add `WT/scan-states.test.tsx`): each outcome (complete, finished with problems, cancelled, failed) is said in words, none by colour alone, announced once per change; progress shows while running; the Scan control stays usable after a failure (FR-001, FR-005, FR-021)

### Implementation for User Story 2

- [X] T018 [US2] Fix whatever T016 and T017 show missing, in `EXT/scan/scan-controller.ts` and `WEB/results/scan-state.ts`; keep the existing behaviour for joining a running scan
- [X] T019 [US2] Write the user guide `docs/analysis-lifecycle.md`: when a scan happens (only when asked), what the out-of-date notice means and what triggers it (including that a file Git ignores counts and that build output and vendor folders do not), how to refresh, cancel and retry, what an earlier-results label means, and the accepted limits of research R3; say that the status "finished with problems" is the `partial` state; link it from `README.md` and `docs/dependency-graph.md` (FR-002, SC-010)

**Checkpoint**: The policy is enforced by tests and written in the guide.

---

## Phase 5: User Story 3 - Cancel safely (Priority: P1)

**Goal**: Cancelling stops the analysis within 3 seconds with no process left, at any point, and closing the extension does the same.

**Independent Test**: Cancel a scan of the large fixture just after it starts, in the middle and just before it ends, and confirm the analyzer process is gone each time; close the extension during a scan and confirm the same.

### Tests for User Story 3

- [X] T020 [P] [US3] Write `IT/cancel.test.ts` against the real analyzer and the fixture of T006: cancel just after start, in the middle (on the first progress message) and just before the end (on the last progress message before the results are sent; if the scan ends first, that case is recorded as skipped and not as a failure); each time the process id from the test API is probed with signal 0 until gone, within 3 s; the status says cancelled; with earlier results they are kept and labelled, without them what was found is shown and said to be incomplete; a new scan then completes (FR-011, FR-012, SC-004)
- [X] T021 [P] [US3] Extend `ET/scan-controller.test.ts` and write `ET/deactivate.test.ts`: disposing the extension while a scan runs cancels it and kills the analyzer through the client; a cancel arriving as the scan finishes ends in one stated outcome, never both; closing the last folder during a scan stops it (FR-013, Spec Edge Cases)
- [X] T022 [P] [US3] Add to `IT/cancel.test.ts` a shutdown case: start a scan of the large fixture, ask the extension to deactivate through the test API (call the disposable the extension registered in T023), and confirm the analyzer's process is gone within 3 s; if the harness cannot do this, record that in `specs/009-analysis-lifecycle-resilience/evidence/validation.md` and cover it by hand in quickstart row 13 (FR-013)

### Implementation for User Story 3

- [X] T023 [US3] In `EXT/extension.ts` register a disposable that calls the scan controller's `cancel()` and waits for the analyzer client to end the process tree; keep `deactivate()` empty as research R7 says; fix anything T020 shows in `EXT/analyzer/analyzer-client.ts` or `EXT/scan/scan-controller.ts` (T020 to T022 green)

**Checkpoint**: Cancel is proved at three points and on shutdown.

---

## Phase 6: User Story 4 - Keep working while it scans (Priority: P1)

**Goal**: The editor never waits more than 200 ms during a scan of the large fixture.

**Independent Test**: Run the large fixture scan while sampling the host's event-loop delay and confirm the worst gap is within the limit beyond a baseline.

### Tests for User Story 4

- [X] T024 [US4] Write `IT/responsiveness.test.ts`: take a baseline of the host's event-loop delay (`monitorEventLoopDelay`) just before, run the scan of the large fixture to the end, and fail if the worst gap exceeds 200 ms beyond the baseline; run it once idle with the watchers on and once while thousands of fixture files are changed at once (FR-027); repeat a few times and use the worst; also assert that status updates arrive in batches during the scan (FR-010, SC-003)

### Implementation for User Story 4

- [X] T025 [US4] If T024 fails, find the blocking work in `EXT/scan/scan-controller.ts`, `EXT/analyzer/analyzer-client.ts` or `EXT/scan/file-fingerprints.ts` (batch handling, hashing) and yield or chunk it, with a unit test in `ET/` for each fix; if it passes at once, record that in the evidence file and add nothing

**Checkpoint**: Responsiveness is measured on a named large fixture.

---

## Phase 7: User Story 5 - Survive changes, bad input and partial failure (Priority: P2)

**Goal**: Files deleted, moved, malformed or unsupported, a stopped analyzer and a stalled scan all end in a stated outcome with diagnostics, never a hang or a crash.

**Independent Test**: Delete, move and corrupt files before and during scans, kill the analyzer, stall it, and confirm each ends with a stated outcome and a diagnostic naming what was skipped.

### Tests for User Story 5

- [X] T026 [P] [US5] Add analyzer tests next to the existing workspace walker and scan tests in `tests/analyzer-unit/` and `tests/analyzer-integration/`: a file deleted or moved between discovery and reading is reported unreadable and the scan continues; a malformed configuration file, a malformed project file and a file with unsupported content each give a diagnostic naming the file and the reason and the rest of the results are returned and marked possibly incomplete; an unreadable folder is reported; none of the diagnostics contains the planted secret (FR-014, FR-015, SC-006, SC-009)
- [X] T027 [P] [US5] Extend `ET/analyzer-client.test.ts` and `ET/analyzer-scan.test.ts`: the analyzer exiting without a result, failing to start, being blocked by the system, printing malformed lines, no progress for 30 s, and running past 10 min each give a failed status with an actionable reason, the process tree is killed, earlier results are kept and labelled, and a new scan can start (use fake timers) (FR-016, FR-017, SC-005)
- [X] T028 [P] [US5] Extend `ET/open-source.test.ts`: opening evidence from a deleted or moved file says "This file is no longer available. Scan the workspace again." and offers a scan when none is running and does not when one is; changed-since-scan says the line may no longer be right; neither shows a raw error (FR-018)
- [X] T029 [P] [US5] Add to `IT/` a test `IT/file-changes.test.ts` that deletes, moves and edits files of the fixture during a real scan and confirms the scan ends in a stated outcome and the change produces the out-of-date notice only for the kinds the scan reads; include deleting and moving a whole folder that holds such files, and if the watcher reports no per-file event for it, make a folder event count when the folder could hold files of those kinds and update `EXT/scan/change-filter.ts` and `ET/change-filter.test.ts` to match (FR-014, FR-025)

### Implementation for User Story 5

- [X] T030 [US5] Fix whatever T026 to T029 show missing, each in the file where it belongs: the walker and scan code in `CORE/`, the client in `EXT/analyzer/analyzer-client.ts`, the controller in `EXT/scan/scan-controller.ts`, the message in `EXT/scan/open-source.ts`; keep the analyzer protocol unchanged (FR-023); if the analyzer changes at all, run the analyzer unit and integration tests

**Checkpoint**: Every failure in FR-022 is covered by a test with its stated result.

---

## Phase 8: Polish & cross-cutting

- [X] T031 [P] Add a test to `tests/extension-e2e/walking-skeleton.test.ts`: with a secret-bearing fixture scanned, force a failure, a cancel and a partial result, and trigger a workspace change; the status messages, diagnostics, notice and log hold no canary and no changed path; and the new code adds no network use or dependency (FR-019, FR-020, SC-009)
- [X] T032 [P] Record the cancel times of T020 and the worst event-loop gap of T024 (these tests write their figures to a file when run with an environment flag) with the machine in `specs/009-analysis-lifecycle-resilience/evidence/performance.md`; `scripts/measure-graph.ts` is not used, because it measures the Webview and these are host figures (SC-003, SC-004)
- [X] T033 [P] Write `docs/adr/0009-analysis-lifecycle.md`: manual refresh with a notice and no automatic scan, the filter mirroring the analyzer's rules with a drift test, the age and mark held in the host, protocol 1.8, cancel on shutdown, and why Git-ignored files count; record the reading of Constitution III for watcher paths, which stay in the host and are never logged
- [X] T034 Try it in real VS Code (quickstart.md rows 1, 2, 17 and 18 only; T036 covers the rest): Tab through the age, notice and status, read the live region, measure the contrast of the new text and marks from computed styles in light, dark and both high-contrast themes against SC-008, narrow to 320 px and enlarge text to 200%; fix what fails, with a test, and record the figures in `specs/009-analysis-lifecycle-resilience/evidence/validation.md`
- [X] T035 Run `npm run check`, `npm test`, `npm run package` and `npm run package:verify`; confirm no new warnings or dependencies and that `EXT/panel/csp.ts` is unchanged
- [X] T036 Carry out every row of [quickstart.md](quickstart.md) "By hand, in real VS Code" and record each result, including any not run, in `specs/009-analysis-lifecycle-resilience/evidence/validation.md`
- [X] T037 Draft the update to the Notion "OutboundLens Architecture" page for the lifecycle, the refresh policy and protocol 1.8, show it to the maintainer and write it once they approve; the feature is not complete until the page reflects it (Constitution IV)

---

## Dependencies & Execution Order

```text
Setup (T001)
  └─ Foundational (T002, T003 → T004, T005, T006)
       └─ US1 (T007–T015)
            ├─ US2 (T016–T019)
            ├─ US3 (T020–T023)
            ├─ US4 (T024–T025)   needs T006
            └─ US5 (T026–T030)
                 └─ Polish (T031–T037)
```

- **US1** is the MVP and the only story that changes the protocol use; the others need only the foundation and the controller changes of T012.
- **US2, US3, US4 and US5** touch `EXT/scan/scan-controller.ts`, so their implementation tasks (T018, T023, T025, T030) are done one after the other; their tests can be written together.
- **US3 and US4** need the fixture of T006 and the test API of T005.
- The plan's "Order of work" lists US5 before US2; this file's order (US1 to US5, by priority) is the one to follow.
- **US5** is P2 and goes last; T026 changes the analyzer only if the tests show a gap.
- Polish needs all five.

## Parallel Examples

**Foundational**: T002, T003, T005, T006 together (T003 stays red until T004).

**US1**: T007, T008, T009, T010 (four test files), then T011 beside T012 and T013.

**US2**: T016 and T017.

**US3**: T020, T021, T022.

**US5**: T026, T027, T028, T029.

**Polish**: T031, T032, T033.

## Implementation Strategy

1. **MVP**: Setup, Foundational and User Story 1. Stop and check: a developer sees when results are from, gets the notice after a relevant change, and no scan starts by itself.
2. Add User Story 2 (policy and retry), then User Story 3 (cancel and shutdown), then User Story 4 (responsiveness), each proved against the real analyzer where it can be.
3. Add User Story 5, the failure and file-change cases.
4. Polish, then the checks in real VS Code.

Each checkpoint leaves a working extension. Commit only when the maintainer asks.
