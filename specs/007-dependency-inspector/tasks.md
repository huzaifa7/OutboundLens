---
description: "Task list for Feature 6: dependency inspector and source navigation"
---

# Tasks: Dependency Inspector and Source Navigation

**Input**: Design documents from `/specs/007-dependency-inspector/`

**Prerequisites**: [plan.md](plan.md), [spec.md](spec.md), [research.md](research.md), [data-model.md](data-model.md), [contracts/](contracts/), [quickstart.md](quickstart.md)

**Tests**: Required. The constitution makes test-driven development mandatory and FR-025 lists what must be covered. In every phase, write the tests first and see them fail before implementing.

## Format: `[ID] [P?] [Story] Description`

- **[P]**: Can run in parallel with the other [P] tasks around it (different files, nothing unfinished needed)
- **[Story]**: US1, US2 or US3 from spec.md

## Path abbreviations

| Short | Path |
|---|---|
| `WEB/` | `src/webview/src/` |
| `GRAPH/` | `src/webview/src/graph/` |
| `EXT/` | `src/extension/src/` |
| `SCHEMA/` | `src/contracts/schemas/` |
| `CORE/` | `src/analyzer/src/OutboundLens.Analyzer.Core/` |
| `WT/` | `tests/webview-unit/` |
| `ET/` | `tests/extension-unit/` |
| `UT/` | `tests/analyzer-unit/OutboundLens.Analyzer.UnitTests/` |
| `IT/` | `tests/analyzer-integration/OutboundLens.Analyzer.IntegrationTests/` |

---

## Phase 1: Setup

- [X] T001 Create and switch to the git branch `007-dependency-inspector` from `main`, keeping the uncommitted `specs/007-dependency-inspector/`; run `npm ci`, `npm run build` and `npm test` and confirm they pass before any change

---

## Phase 2: Foundational (blocks all stories)

**Purpose**: Protocol 1.6 and the fixtures every story is tested against.

- [X] T002 [P] Add valid examples to `src/contracts/examples/valid/` (`webview/openSource` with `placement` and `keepFocus`; a graph view with `inspectorScroll`) and invalid ones to `src/contracts/examples/invalid/` (unknown `placement`, non-boolean `keepFocus`, extra property, negative and over-limit `inspectorScroll`); confirm `ET/contracts.test.ts` fails
- [X] T003 In `SCHEMA/webview-message.schema.json` add data-model.md `OpenSourcePayload.placement` and `OpenSourcePayload.keepFocus` and data-model.md `GraphViewPayload.inspectorScroll`, all optional; set protocol 1.6 in `src/contracts/src/index.ts` and `CORE/Protocol/ProtocolVersions.cs`; run `npm run contracts:generate`; update the version `1.5` wherever tests and `scripts/measure-graph.ts` state it (search `tests/`, `UT/`, `IT/` and `scripts/`) and confirm `npm test` passes
- [X] T004 Extend `tests/fixtures/attribution/` or `tests/fixtures/classification/` so that between them they hold every case in the spec's last Assumption: code with neither a known class nor method, code with a method but no known class (a local function in top-level statements), code with a class but no known method, a dependency with evidence both under an application and under none, a shared one, an unattributed one and one reached through a library; update the matching `expected-*.json` and README, regenerate `tests/webview-unit/recorded/` through `IT/GraphFixtureTests.cs`, and keep the integration and Webview tests passing

**Checkpoint**: Protocol 1.6 builds and every existing test passes.

---

## Phase 3: User Story 1 - See everything known about a dependency (Priority: P1) 🎯 MVP

**Goal**: Selecting a dependency opens an inspector that lists what it is and every piece of evidence for it.

**Independent Test**: On the fixtures, select a dependency declared in configuration and used in code: the inspector shows its category, name and every place, each with file, line and key path or class and method.

### Tests for User Story 1

- [X] T005 [P] [US1] Write `WT/inspect.test.ts` for data-model.md Inspection and EvidenceItem: name equal to the graph's; `address` absent when empty; `refersTo` for unresolved dependencies from configuration and from code, with and without a name; every finding the results hold for the dependency appears and nothing else, on the recorded fixtures (SC-001); `evidenceCount` counts a finding under two applications once; evidence ordered by folder, file, line, column and applications as the list view orders them (FR-012); class and method present, class only, method only, and neither; `incomplete` for each of `scan.result_limit_reached` and `scan.file_too_large` and not otherwise; unknown id gives `undefined`; the input is not changed
- [X] T006 [P] [US1] Write `WT/inspector.test.tsx` for [contracts/inspector-view.md](contracts/inspector-view.md) "Contents" and "One evidence item": heading, facts, the evidence-is-not-runtime note, the incomplete notice, the count wording for 1 and many, key path, environment, differing masked value, "Class and method not known", "Class not known" and "Method not known", kind of reference, folder names only with several folders, status, Local and Git-ignored markers worded as in the list view; no words about callers or execution; markup in a name appears as text; no `OUTBOUNDLENS_CANARY`
- [X] T007 [P] [US1] Write `WT/inspector-selection.test.tsx`: selecting a dependency shows the inspector and no selection bar; selecting another replaces all of it and scrolls to the top; selecting an application shows the selection bar with its count and no inspector; **Close** and Escape clear the selection and return focus to the node; selecting does not move focus; Tab goes from the graph into the inspector and Shift+Tab back without closing it; the region is labelled and announces "*name*, N pieces of evidence" on opening and on change (FR-020, FR-021)
- [X] T008 [P] [US1] Write `WT/inspector-state.test.tsx`: data-model.md `GraphViewPayload.inspectorScroll` is saved on scrolling, restored after the view is reloaded and after **Show in list** and back, and dropped when the selection changes; new results keep the inspector on the same dependency or close it; with focus inside, new results keep focus on the same evidence item, or move it to the heading, or to the graph when the inspector closes (FR-031); earlier results shown during a scan, after a failure and after a cancel

### Implementation for User Story 1

- [X] T009 [P] [US1] Move the wording of references and evidence markers from `WEB/results/DependencyEntry.tsx` into `WEB/results/evidence-text.ts`, changing no behaviour; the existing list view tests still pass
- [X] T010 [US1] Implement `GRAPH/inspect.ts` per data-model.md `Inspection.id`, `Inspection.name`, `Inspection.category`, `Inspection.product`, `Inspection.status`, `Inspection.address`, `Inspection.refersTo`, `Inspection.owners`, `Inspection.unowned`, `Inspection.evidenceCount`, `Inspection.incomplete`, `EvidenceItem.findingId`, `EvidenceItem.workspaceFolder`, `EvidenceItem.origin`, `EvidenceItem.folderName`, `EvidenceItem.filePath`, `EvidenceItem.line`, `EvidenceItem.column`, `EvidenceItem.status`, `EvidenceItem.local`, `EvidenceItem.gitIgnored`, `EvidenceItem.keyPath`, `EvidenceItem.value`, `EvidenceItem.environment`, `EvidenceItem.refersTo`, `EvidenceItem.className`, `EvidenceItem.methodName`, `EvidenceItem.api` and `EvidenceItem.declaredAt`, plus each owner's `Owner.applicationId`, `Owner.name` and `Owner.evidence` and each group's `UnownedGroup.status` and `UnownedGroup.evidence` (the rest of Owner and UnownedGroup comes in User Story 3)
- [X] T011 [US1] Implement `GRAPH/Inspector.tsx` showing an Inspection per [contracts/inspector-view.md](contracts/inspector-view.md), with places as plain text for now (they become actions in User Story 2), **Close**, **Show in list**, the labelled region, headings and the announcement
- [X] T012 [US1] In `GRAPH/GraphView.tsx`, `GRAPH/view-state.ts` and `WEB/App.tsx`: show the inspector for a selected dependency and the selection bar only for an application; Escape and **Close**; remember the scroll; focus rules of FR-031; update the tests in `WT/graph-interaction.test.tsx` and others that expected the selection bar for a dependency
- [X] T013 [US1] In `GRAPH/graph.css`, lay out the canvas and inspector per [contracts/inspector-view.md](contracts/inspector-view.md) "Placement" (a media query at 900 px; minimum heights 320 px and 200 px; wrapping; no sideways scrolling; four themes); in `GRAPH/GraphCanvas.tsx` pan the least needed to keep the selected node in view when the canvas shrinks, without saving that as the developer's own pan and without re-opening the view (FR-003), with a test in `WT/inspector-selection.test.tsx`

**Checkpoint**: User Story 1 works on its own: a developer can read where every dependency comes from.

---

## Phase 4: User Story 2 - Open the code or configuration (Priority: P1)

**Goal**: Every place in the inspector and the list view opens its file, beside OutboundLens from the inspector, and a changed file is pointed out.

**Independent Test**: With a dependency selected on a panned and zoomed graph, open a configuration entry and a code reference: each lands on its line beside the view; edit a file and open it again to get the warning.

### Tests for User Story 2

- [X] T014 [P] [US2] Write `ET/editor-column.test.ts` for [contracts/source-navigation.md](contracts/source-navigation.md) "Column": last-used column kept; not used if closed or now OutboundLens's; nearest right, then nearest left, then a new one; never OutboundLens's own
- [X] T015 [P] [US2] Write `ET/file-fingerprints.test.ts` for data-model.md FileFingerprint using real files in a temporary folder: unchanged; saved with the same bytes after the scan (unchanged); edited; deleted; unsaved edits; modified after the scan started; unreadable at fingerprinting; a file named only by `declaredAt`; each file read once however many findings name it
- [X] T016 [P] [US2] Extend `ET/open-source.test.ts` for [contracts/source-navigation.md](contracts/source-navigation.md) "What the host does": configuration findings, with line and without; line past the end; `declaration` on a configuration finding rejected; `placement` and `keepFocus` passed on and defaulted; a link inside the workspace leading outside it is not opened and gives the same message as an open failure (use a real symlink or junction, skipping only if the platform refuses to create one); open failure offers **Scan again**; changed file warns after opening, unchanged does not; one warning per file on screen at a time; no **Scan again** on either message while a scan runs; no path or hash in the log
- [X] T017 [P] [US2] Extend `ET/scan-controller.test.ts`: either kind of finding can be looked up by folder and id; fingerprints are taken as batches arrive; earlier results held during a new scan keep their own fingerprints; fingerprints never appear in `results()`
- [X] T018 [P] [US2] Write `WT/inspector-open.test.tsx`: every item and every declaration is a button; click and Enter send `webview/openSource` with `placement: "beside"` and `keepFocus: false`; Space sends `keepFocus: true` once and does not also click; focus stays on the button; the Enter and Space hint is visible and describes the buttons
- [X] T019 [P] [US2] Extend `WT/dependency-entry.test.tsx`: configuration entries are buttons that send `webview/openSource` without `placement`; Space on them behaves as a normal button (FR-028, FR-030)

### Implementation for User Story 2

- [X] T020 [P] [US2] Implement `EXT/scan/editor-column.ts` as a pure function of the open columns, OutboundLens's column and the last one used
- [X] T021 [P] [US2] Implement `EXT/scan/file-fingerprints.ts` per data-model.md `FileFingerprint.key`, `FileFingerprint.hash` and `FileFingerprint.modifiedDuringScan`, reading a few files at a time and never throwing (research R5)
- [X] T022 [US2] In `EXT/scan/scan-controller.ts`, fingerprint evidence files as batches arrive, keep the fingerprints with the held or incoming results, and replace `sourceFinding` with a lookup of either kind of finding that also gives its fingerprint
- [X] T023 [US2] In `EXT/scan/open-source.ts`, implement the contract: either finding per data-model.md `OpenSourcePayload.workspaceFolder`, `OpenSourcePayload.findingId` and `OpenSourcePayload.target`; the real-path check, with the developer told when it refuses; `placement` and `keepFocus`; the **Scan again** offer on failure, left out while a scan runs; the changed-file warning
- [X] T024 [US2] In `EXT/panel/panel.ts` expose the column OutboundLens is in, and in `EXT/extension.ts` wire the editor (open as preview, column, `preserveFocus`, unsaved-edit check), the warning with its button, and the fingerprints
- [X] T025 [US2] In `GRAPH/Inspector.tsx`, `GRAPH/GraphView.tsx` and `WEB/App.tsx`, make places and declarations open actions with the Space behaviour of research R7
- [X] T026 [US2] In `WEB/results/DependencyEntry.tsx`, give configuration entries an open action
- [X] T027 [US2] Add a test to `tests/extension-integration/scan.test.ts`: after a real scan of the reference fixtures, opening every configuration and code finding that has a line with `placement: "beside"` shows the right file with the cursor on that line (SC-002), always in the same column and never the panel's, as a preview that replaces the one before (FR-017); one of each kind opened without `placement` lands where it does today
- [X] T028 [US2] Try it in real VS Code now (quickstart.md rows 2 to 4): confirm Space leaves focus in the inspector; if it does not, have the Webview take focus back, with a test. Also open a changed file, let its warning slide into the notification centre and open it again: it must be given again. If the host cannot tell that the first has left the screen, ask the maintainer to reword FR-029 to "not again while an earlier one has not been dismissed"; record the result in `specs/007-dependency-inspector/evidence/validation.md`

**Checkpoint**: User Stories 1 and 2 work: evidence can be read and verified.

---

## Phase 5: User Story 3 - Know which applications it belongs to, and how sure that is (Priority: P1)

**Goal**: The inspector says how each application is linked and why evidence belongs to none.

**Independent Test**: Select a dependency used by two applications (one through a library), then a shared one, then an unattributed one, and read what the inspector says about ownership.

### Tests for User Story 3

- [X] T029 [P] [US3] Write `WT/inspect-ownership.test.ts` for data-model.md Owner and UnownedGroup: `link` for every combination of `via` and `matchedBySettingName`, and the most direct of several; libraries and settings collected; `through` and `matchedSetting` on the right items only; `detail` only for same-named applications; one unowned group per status, reason and project, shared before unattributed; a dependency with both owners and unowned evidence; one with no owners
- [X] T030 [P] [US3] Write `WT/inspector-ownership.test.tsx` for [contracts/inspector-view.md](contracts/inspector-view.md) contents 2, 6 and 7: the four link sentences; "Through *library*" and "Matched by setting name"; **Shared** or **Unattributed** at the top only when no application has it, and then no application named; reasons worded as in the list view; inferred and unresolved labelled; no score

### Implementation for User Story 3

- [X] T031 [US3] In `GRAPH/inspect.ts` add data-model.md `Owner.detail`, `Owner.link`, `Owner.libraries`, `Owner.settings`, `EvidenceItem.through`, `EvidenceItem.matchedSetting`, `UnownedGroup.reason` and `UnownedGroup.project`
- [X] T032 [US3] In `GRAPH/Inspector.tsx` show the link sentences, the per-item markers, the unowned sections with their reasons and the top-level label

**Checkpoint**: All three stories work.

---

## Phase 6: Polish & cross-cutting

- [X] T033 [P] Add a test to `tests/extension-e2e/walking-skeleton.test.ts`: with a secret-bearing fixture scanned and a dependency inspected, no canary appears in the remembered view state or the log (SC-007)
- [X] T034 [P] Extend `scripts/measure-graph.ts` to time from selecting a dependency to the inspector showing it, with 100 evidence items in a 200-node graph and with 500; record the figures and machine in `specs/007-dependency-inspector/evidence/performance.md`; fix before continuing if over 200 ms or 1 s (SC-004, SC-009); also record scan time with and without fingerprinting on the largest fixture, and fix before continuing if fingerprinting adds more than 10%
- [X] T035 [P] Write the user guide `docs/dependency-inspector.md` (opening it, reading evidence and ownership, Enter and Space, the changed-file warning, what it does not show), link it from `README.md`, and correct what `docs/dependency-graph.md` says happens on selecting a dependency (FR-024)
- [X] T036 [P] Write `docs/adr/0007-dependency-inspector.md`: the host reads evidence files to tell whether they changed (research R5), the link check, and protocol 1.6
- [X] T037 Run `npm run check`, `npm test`, `npm run package` and `npm run package:verify`; confirm no new warnings or dependencies and that `EXT/panel/csp.ts` is unchanged
- [X] T038 Carry out every row of [quickstart.md](quickstart.md) "In VS Code" and record each result, including any not run, in `specs/007-dependency-inspector/evidence/validation.md`
- [X] T039 Draft the update to the Notion "OutboundLens Architecture" page for the inspector and the host's file comparison, show it to the maintainer and write it once they approve; the feature is not complete until the page reflects it (Constitution IV)

---

## Dependencies & Execution Order

```text
Setup (T001)
  └─ Foundational (T002 → T003 → T004)
       └─ US1 (T005–T013)
            ├─ US2 (T014–T028)
            └─ US3 (T029–T032)
                 └─ Polish (T033–T039)
```

- **US2** needs the inspector from US1 for its Webview tasks (T018, T025). Its host tasks (T014–T017, T020–T024) need only Phase 2 and can start alongside US1.
- **US3** needs US1 and not US2.
- US2 and US3 both change `GRAPH/Inspector.tsx`, so T025 and T032 are done one after the other.
- Polish needs all three.

## Parallel Examples

**US1**: T005, T006, T007, T008 (four test files), then T009 beside T010.

**US2**: T014 to T019 (six test files), then T020 and T021.

**US3**: T029 and T030.

**Polish**: T033, T034, T035, T036.

## Implementation Strategy

1. **MVP**: Setup, Foundational and User Story 1. Stop and check: every dependency's evidence can be read, with file and line.
2. Add User Story 2. Check Space and focus in real VS Code (T028) before building further on it.
3. Add User Story 3.
4. Polish, then the checks in VS Code.

Each checkpoint leaves a working extension. Commit only when the maintainer asks.
