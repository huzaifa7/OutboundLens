---
description: "Task list for Feature 5: Interactive dependency graph"
---

# Tasks: Interactive Dependency Graph (Feature 5)

**Input**: Design documents from `specs/006-dependency-graph/`: [plan.md](plan.md), [spec.md](spec.md), [research.md](research.md), [data-model.md](data-model.md), [contracts/graph-view.md](contracts/graph-view.md), [contracts/protocol-1.5.md](contracts/protocol-1.5.md), [quickstart.md](quickstart.md)

**Tests**: Required (constitution Principle V, spec FR-025). In every phase, write the tests first and see them fail before implementing.

## Format: `[ID] [P?] [Story] Description`

- **[P]**: can run in parallel (different files, no dependency on an unfinished task)
- **[Story]**: US1–US4, matching the user stories in spec.md

## Path shorthand

| Short | Path |
|---|---|
| `GRAPH/` | `src/webview/src/graph/` (new) |
| `WEB/` | `src/webview/src/` |
| `EXT/` | `src/extension/src/` |
| `SCHEMA/` | `src/contracts/schemas/` |
| `CORE/` | `src/analyzer/src/OutboundLens.Analyzer.Core/` |
| `ATT/` | `src/analyzer/src/OutboundLens.Analyzer.Attribution/` |
| `WT/` | `tests/webview-unit/` |
| `ET/` | `tests/extension-unit/` |
| `UT/` | `tests/analyzer-unit/OutboundLens.Analyzer.UnitTests/` |
| `IT/` | `tests/analyzer-integration/OutboundLens.Analyzer.IntegrationTests/` |

Run npm and Vitest from PowerShell (Vitest fails from Git Bash on this machine).

---

## Phase 1: Setup

- [X] T001 Create and switch to the git branch `006-dependency-graph` from `main`, keeping the uncommitted `specs/006-dependency-graph/` and `.specify/feature.json`; run `npm ci`, `npm run build` and `npm test` and confirm they pass before any change
- [X] T002 Add `@xyflow/react` at exactly `13.1.0` to the dependencies in `src/webview/package.json` (research R1), run `npm install` and `npm audit`, and add its row to `docs/dependencies.md`; confirm `tests/scripts-unit/dependency-register.test.ts` passes and that every new transitive licence is on the allow-list in `docs/repository-governance.md`
- [X] T003 [P] Add `WT/flow-stubs.ts` with the `ResizeObserver` and `DOMMatrixReadOnly` stubs React Flow needs under jsdom (research R11), with a smoke test in `WT/flow-stubs.test.tsx` that renders an empty `ReactFlow`

---

## Phase 2: Foundational (blocks every story)

**Purpose**: Protocol 1.5, with behaviour otherwise unchanged. [contracts/protocol-1.5.md](contracts/protocol-1.5.md)

- [X] T004 [P] Add valid examples to `src/contracts/examples/valid/` (a scan summary with `projectFilesFound`, a scan status with `showingEarlierResults`, `webview/saveGraphView`, `host/graphView`) and invalid ones to `src/contracts/examples/invalid/` (negative count, `showingEarlierResults: false`, unknown property, non-hex id, `view` outside its values, zoom out of range, more than 5,000 moved entries)
- [X] T005 [P] Add data-model.md "Contract additions" `ScanSummary.projectFilesFound` to `SCHEMA/scan-summary.schema.json`
- [X] T006 [P] In `SCHEMA/webview-message.schema.json` add data-model.md "Contract additions" `ScanStatusPayload.showingEarlierResults`, and the messages `webview/saveGraphView` and `host/graphView` whose payload implements data-model.md `GraphViewState.view`, `GraphViewState.selectedId`, `GraphViewState.moved` and `GraphViewState.viewport`
- [X] T007 Set protocol 1.5 in `src/contracts/src/index.ts` and `CORE/Protocol/ProtocolVersions.cs`, run `npm run contracts:generate`, add the two new message types to the allow-lists in `EXT/panel/message-router.ts` (accepted and ignored for now) and `WEB/bridge.ts`, and update the version `1.4` in `UT/RequestDispatcherTests.cs`, `UT/ScanProtocolTests.cs`, `IT/ScanRunner.cs`, `ET/{analyzer-client,analyzer-scan,host-session,message-router}.test.ts`, `WT/{App,dependency-entry,results-list}.test.tsx`, `WT/view-fixtures.ts` and `tests/extension-integration/scan.test.ts`

**Checkpoint**: `npm run check` and `npm test` pass; the panel looks as it did before.

---

## Phase 3: User Story 1 — See which applications depend on what, as a picture (P1) 🎯 MVP

**Goal**: The panel opens on a graph of exactly the applications, dependencies and attributions in the results, arranged automatically, with the list one switch away.

**Independent Test**: Scan a fixture with several applications, a dependency used by two of them and an application with none. The graph shows exactly those nodes and lines, applications left, dependencies right by category, nothing overlapping.

### Fixtures and tests first

- [X] T008 [US1] Extend `tests/fixtures/classification/` (or `tests/fixtures/attribution/`) so that between them they hold every case in the spec's Assumptions: all six categories, a shared dependency, an unattributed one and a line indirect through a library (a line indirect through a setting name alone cannot come out of the analyzer; see the spec's Assumptions); update the matching `expected-*.json` and README, and keep `IT/ClassificationScanTests.cs` and `IT/AttributionScanTests.cs` passing; add an integration test in `IT/GraphFixtureTests.cs` that records each of these two fixtures' scan results in `tests/webview-unit/recorded/` and fails if a recording is out of date
- [X] T009 [P] [US1] Write `WT/graph-describe.test.ts` for data-model.md GraphDescription, ApplicationNode, DependencyNode and Line: one node per application and dependency; one line per pair however many records; no line without an attribution; unknown references ignored; direct and indirect for every combination of `via` and `matchedBySettingName`; shared wins over unattributed; no `unowned` when any attribution exists; name equal to the list view's label; `detail` only for look-alikes; categories in fixed order; the input results are not changed; also run against the recorded fixture results from T008: every application, dependency and attributed pair appears and nothing else (SC-001)
- [X] T010 [P] [US1] Write `WT/graph-arrange.test.ts` for data-model.md Arrangement and research R3: applications left of all dependencies; categories contiguous and in order; no two automatic nodes overlap (check with 0, 1, 60 and 1,050 nodes); same input gives same output whatever the input order; dependencies wrap into several columns; moved nodes get exactly their position and automatic nodes never overlap them; also arrange the recorded fixture results from T008 and check that no nodes overlap (SC-002)
- [X] T011 [P] [US1] Write `WT/graph-view.test.tsx`: the panel shows the graph first; the **Graph** / **List** switch works; the evidence sentence of FR-006 is shown; one node per entry of the description; a name containing markup appears as text; no `OUTBOUNDLENS_CANARY` in the rendered graph; the problems, projects needing review, and shared and unattributed results are all still reachable in the list (FR-020); applications and dependencies have different shapes; shared and unattributed dependencies are marked in text; indirect lines are dashed and direct ones solid (US1 scenarios 2, 8 and 9)

### Implementation

- [X] T012 [US1] Implement `GRAPH/describe.ts` (results → description), building on `WEB/results/organise.ts`, per data-model.md `GraphDescription.applications`, `GraphDescription.dependencies`, `GraphDescription.lines`, `GraphDescription.categories`, `ApplicationNode.id`, `ApplicationNode.name`, `ApplicationNode.kinds`, `ApplicationNode.detail`, `DependencyNode.id`, `DependencyNode.name`, `DependencyNode.category`, `DependencyNode.product`, `DependencyNode.status`, `DependencyNode.unowned`, `DependencyNode.reasons`, `DependencyNode.detail`, `Line.applicationId`, `Line.dependencyId` and `Line.indirect`
- [X] T013 [US1] Implement `GRAPH/arrange.ts` (description + moved → positions) per data-model.md Arrangement and research R3
- [X] T014 [US1] Implement `GRAPH/Nodes.tsx` (application and dependency node components with distinct shapes, showing the name, kind or category in text, and the **Shared** and **Unattributed** marks) and `GRAPH/GraphCanvas.tsx` (React Flow with those nodes, positions from `arrange`, fit to view with minimum zoom 0.02, lines dashed where `Line.indirect` and otherwise solid, which cannot be created, selected or removed, nodes not connectable), with `GRAPH/graph.css` importing `@xyflow/react/dist/style.css`
- [X] T015 [US1] Implement `GRAPH/GraphView.tsx` (canvas and the FR-006 sentence; a plain "no graph yet" message when there are no nodes) and add the **Graph** / **List** switch to `WEB/App.tsx`, graph first, per contracts/graph-view.md "Panel layout"
- [X] T016 [US1] Write `scripts/measure-graph.ts` (research R12), run it against the real graph component at 200 nodes with 300 lines and at 1,000 dependencies, and record the figures and machine specification in `specs/006-dependency-graph/evidence/performance.md`; if SC-004 or SC-005 appearance is far off, fix before continuing; give the script a `--show` option that opens a generated graph of 3 applications and 30 dependencies in the browser, for the SC-003 check

**Checkpoint**: MVP. Quickstart steps 1 and 2 pass by hand.

---

## Phase 4: User Story 2 — Tell dependency kinds apart at a glance (P1)

**Goal**: Category colour with text, status badges, a legend, readable in every theme and at every zoom.

**Independent Test**: Scan a fixture holding all six categories. Each node has its category's colour and name, the legend lists exactly those present, and everything is still identifiable without colour.

### Tests first

- [X] T017 [P] [US2] Write `WT/graph-nodes.test.tsx` for contracts/graph-view.md "Nodes" and "Lines": category and product text; application kind and look-alike detail; "Inferred" and "Unresolved" badges; no dashed node border (FR-031); below zoom 0.5 text is not drawn; a hovered, focused or selected node shows the screen-size label with name, category or kind, status and ownership (FR-027)
- [X] T018 [P] [US2] Write `WT/graph-legend.test.tsx`: one row per category present and no others, the other rows of contracts/graph-view.md "Legend", shown at first, hidden and shown by its button

### Implementation

- [X] T019 [US2] Complete `GRAPH/Nodes.tsx` per contracts/graph-view.md "Nodes", including the far-zoom drawing and the `NodeToolbar` label (research R4), reusing the words in `WEB/results/text.ts`
- [X] T020 [P] [US2] Implement `GRAPH/Legend.tsx` per contracts/graph-view.md "Legend" and add it to `GRAPH/GraphView.tsx`
- [X] T021 [US2] Style `GRAPH/graph.css` per contracts/graph-view.md "Colours and themes": Feature 4's category colours, React Flow variables mapped to VS Code theme variables, high-contrast borders, usable at 320 px wide

**Checkpoint**: Quickstart steps 3 and 10 pass by hand.

---

## Phase 5: User Story 3 — Move around and focus on one thing (P1)

**Goal**: Pan, zoom, fit, reset, re-arrange, move nodes, select with its neighbourhood highlighted, go to the list, all by mouse or keyboard, remembered while VS Code is open.

**Independent Test**: On a graph larger than the view, pan, zoom, fit, select an application and a dependency, move a node, re-arrange and reset, once with a mouse and once with the keyboard only.

### Tests first

- [X] T022 [P] [US3] Write `WT/graph-navigate.test.ts` for the arrow-key rules in contracts/graph-view.md "Keyboard": up and down within a column, left and right to the nearest node, at the edges, with moved nodes, and with only one column
- [X] T023 [P] [US3] Write `WT/graph-spoken.test.ts` for contracts/graph-view.md "Spoken description": applications and dependencies, status, ownership, indirect connections, no connections, exactly ten, eleven or more
- [X] T024 [P] [US3] Write `WT/graph-interaction.test.tsx`: select and clear by click and keyboard; neighbours and lines highlighted and the rest faded; the selection bar's contents with no evidence (FR-032); **Show in list** focuses the first entry; **Fit**, **Reset** and **Re-arrange** behave per FR-012 and FR-016; every key in contracts/graph-view.md "Keyboard"; the canvas is one tab stop; focus is kept or moves to the canvas when results are replaced and returns after switching from the list; each node has its spoken description
- [X] T025 [P] [US3] Write `ET/graph-view-store.test.ts` and extend `ET/host-session.test.ts` and `ET/message-router.test.ts`: the state is stored from `webview/saveGraphView`; `host/graphView` is sent after `webview/ready` and before the scan status; invalid payloads are rejected; nothing from the payload is logged; `no_workspace` empties it
- [X] T026 [P] [US3] Write `WT/graph-view-state.test.tsx` for data-model.md GraphViewState rules: restored from `host/graphView`; saved after selection, view switch, node drop and after panning or zooming stops, not during; on new results, moved nodes and selection that still exist are kept and others dropped; a changed viewport is kept and an unchanged one refits

### Implementation

- [X] T027 [P] [US3] Implement `GRAPH/navigate.ts`
- [X] T028 [P] [US3] Implement `GRAPH/spoken.ts` and use it as each node's accessible label in `GRAPH/GraphCanvas.tsx`
- [X] T029 [US3] Add selection, highlighting and the selection bar to `GRAPH/GraphCanvas.tsx` and `GRAPH/GraphView.tsx`
- [X] T030 [US3] Add focus targets to `WEB/results/ApplicationsView.tsx`, `WEB/results/DependencyEntry.tsx` and `WEB/results/ResultsList.tsx`, and wire **Show in list** in `WEB/App.tsx`
- [X] T031 [US3] Implement `GRAPH/Toolbar.tsx` and node dragging in `GRAPH/GraphCanvas.tsx`: zoom, fit, reset, re-arrange, legend toggle
- [X] T032 [US3] Implement the keyboard model of research R5 in `GRAPH/GraphCanvas.tsx`: React Flow's keyboard handling off, roving focus using `navigate`, the keys and focus rules in contracts/graph-view.md "Keyboard", visible focus
- [X] T033 [US3] Implement `EXT/panel/graph-view-store.ts` (in memory only) and wire it into `EXT/panel/host-session.ts`, `EXT/panel/message-router.ts` and `EXT/extension.ts`, and expose the stored state as `graphView()` in `EXT/test-api.ts` for the editor tests
- [X] T034 [US3] Restore and save the view state in `WEB/App.tsx` and `GRAPH/GraphView.tsx` per data-model.md `GraphViewState.view`, `GraphViewState.selectedId`, `GraphViewState.moved` and `GraphViewState.viewport`

**Checkpoint**: Quickstart steps 4, 5 and 8 pass by hand.

---

## Phase 6: User Story 4 — Understand why the graph is empty or incomplete (P2)

**Goal**: Every state explains itself and offers the next step, and a re-scan never takes away a working graph.

**Independent Test**: Put the view into each of the eight states of FR-018 and confirm each says what happened and offers the right next step.

### Tests first

- [X] T035 [P] [US4] Write `WT/graph-panel-state.test.ts` covering every row of data-model.md "Panel states" and the order of precedence in FR-018, including a partial scan with nothing found never reported as unsupported, and no unsupported report when `projectFilesFound` is absent
- [X] T036 [P] [US4] Extend `ET/scan-controller.test.ts` for every cell of data-model.md "Held results": earlier results kept and new batches not sent; complete and partial replace them in one `reset` message sent before the status; failed and cancelled discard the new ones and keep `showingEarlierResults`; it stays set until a scan finishes; first scans stream as before; `sourceFinding` and folder names follow the held results; no folder open clears everything
- [X] T037 [P] [US4] Add tests to `UT/ScanProtocolTests.cs` and `IT/AttributionScanTests.cs`: the summary counts `.csproj` files, is 0 for a folder with none including one holding only F# or Visual Basic projects, and excludes ignored and build-output folders
- [X] T038 [P] [US4] Write `WT/graph-states.test.tsx`: the message and actions of each state; **Scan workspace**, **Cancel**, **Try again**, **See problems** and **See the list** by keyboard; the earlier graph stays usable with progress above it and is labelled after failure or cancel, in the list view too; the scan announcement does not report earlier results as what a cancelled re-scan found

### Implementation

- [X] T039 [US4] Report data-model.md "Contract additions" `ScanSummary.projectFilesFound` from the analyzer: count the projects in `ATT/Attributor.cs`, carry the count through `CORE/RequestDispatcher.cs` and add it to `CORE/Protocol/ScanSummary.cs`
- [X] T040 [US4] Implement data-model.md "Held results" in `EXT/scan/scan-controller.ts`, sending `ScanStatusPayload.showingEarlierResults`
- [X] T041 [US4] Implement `GRAPH/panel-state.ts`
- [X] T042 [US4] Show every state in `GRAPH/GraphView.tsx`, label earlier results in `WEB/App.tsx`, and correct the announcements in `WEB/results/scan-state.ts`

**Checkpoint**: Quickstart steps 6, 7 and 9 pass by hand.

---

## Phase 7: Polish and cross-cutting

- [X] T043 [P] Write `docs/dependency-graph.md` (FR-024): how to read nodes, lines and the legend, what a line does and does not mean, controls, keyboard, what is remembered, limitations; link it from `README.md`
- [X] T044 [P] Write `docs/adr/0006-dependency-graph.md`: React Flow; our own layout instead of ELK.js and why (research R2); the host keeping earlier results and view state
- [X] T045 [P] Extend `tests/extension-e2e/walking-skeleton.test.ts`: after a scan the panel still answers a ping with the graph drawn, and no planted canary appears in the results or in `graphView()` (SC-008)
- [X] T046 Run `node scripts/measure-graph.ts` on the finished graph, including selection, pan and zoom, and complete `specs/006-dependency-graph/evidence/performance.md` against SC-004 and SC-005
- [X] T047 Run `npm run check`, `npm test`, `npm run package` and `npm run package:verify`; confirm no new warnings and that the Webview security policy in `EXT/panel/csp.ts` is unchanged
- [X] T048 Carry out the by-hand steps of [quickstart.md](quickstart.md), including the SC-003 timing check (using `node scripts/measure-graph.ts --show`) and the three themes (which need the maintainer), and record each result, including any not run, in `specs/006-dependency-graph/evidence/validation.md` (the maintainer accepted Claude's runs in place of their own, 2026-12-11)
- [X] T049 Tell the maintainer that the Notion architecture reference still names ELK.js, and update it only with their approval (Constitution IV)

---

## Dependencies & Execution Order

```text
Setup (T001–T003)
  └─ Foundational (T004–T007)
       └─ US1 (T008–T016)  ← MVP
            ├─ US2 (T017–T021)
            │    └─ US3 (T022–T034)   (selection and legend toggle build on US2's nodes and legend)
            └─ US4 (T035–T042)
                 └─ Polish (T043–T049), after US2, US3 and US4
```

- US2 and US4 need only US1. US3 follows US2 because both change `GRAPH/Nodes.tsx` and `GRAPH/GraphCanvas.tsx`.
- T009–T011 before T012–T015. T012 before T013, T014.
- T029, T031 and T032 all change `GraphCanvas.tsx`: do them in that order.
- T033 before T034. T039 and T040 before T042.
- T034 and T042 both change `App.tsx`: do not run them at the same time.

## Parallel Opportunities

| Story | Can run together |
|---|---|
| Foundational | T004, T005, T006 |
| US1 | T009, T010, T011 |
| US2 | T017, T018; then T019 with T020 |
| US3 | T022–T026; then T027 with T028 |
| US4 | T035–T038 |
| Polish | T043, T044, T045 |

Example for US1: write `graph-describe.test.ts`, `graph-arrange.test.ts` and `graph-view.test.tsx` together, then implement `describe.ts`, `arrange.ts` and the components in order.

## Implementation Strategy

1. **MVP**: Setup, Foundational and US1 give a correct, arranged graph beside the existing list. Measure performance here, while changing course is cheap.
2. **US2** makes it readable at a glance.
3. **US3** makes it usable on a real repository and with a keyboard.
4. **US4** makes the empty and failure cases honest and keeps the graph during re-scans.
5. **Polish**, then one pull request.

The first three stories are all P1: the feature is not ready to release until US1 to US3 are done, because keyboard use (US3) and distinctions without colour (US2) are required by the constitution.
