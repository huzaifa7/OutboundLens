---
description: "Task list for Feature 7: search, filters and graph usability"
---

# Tasks: Search, Filters and Graph Usability

**Input**: Design documents from `/specs/008-search-filters-usability/`

**Prerequisites**: [plan.md](plan.md), [spec.md](spec.md), [research.md](research.md), [data-model.md](data-model.md), [contracts/](contracts/), [quickstart.md](quickstart.md)

**Tests**: Required. The constitution makes test-driven development mandatory. In every phase, write the tests first and see them fail before implementing.

## Format: `[ID] [P?] [Story] Description`

- **[P]**: Can run in parallel with the other [P] tasks around it (different files, nothing unfinished needed)
- **[Story]**: US1 to US5 from spec.md

## Path abbreviations

| Short | Path |
|---|---|
| `WEB/` | `src/webview/src/` |
| `GRAPH/` | `src/webview/src/graph/` |
| `RESULTS/` | `src/webview/src/results/` |
| `EXT/` | `src/extension/src/` |
| `SCHEMA/` | `src/contracts/schemas/` |
| `CORE/` | `src/analyzer/src/OutboundLens.Analyzer.Core/` |
| `WT/` | `tests/webview-unit/` |
| `ET/` | `tests/extension-unit/` |
| `UT/` | `tests/analyzer-unit/OutboundLens.Analyzer.UnitTests/` |

In data-model.md, `FilterState.categories`, `FilterState.excludeUnclassified` and `FilterState.search` are the three fields of the Filter state table.

---

## Phase 1: Setup

- [X] T001 Confirm you are on the git branch `008-search-filters-usability` (created from `main` at the merge of PR #27), keeping the uncommitted `specs/008-search-filters-usability/`; run `npm ci`, `npm run build` and `npm test` and confirm they pass before any change

---

## Phase 2: Foundational (blocks all stories)

**Purpose**: Protocol 1.7, the remembered filters, and the fixtures every story is tested against.

- [X] T002 [P] Add valid examples to `src/contracts/examples/valid/` (a graph view with no `filters`; `filters: {}`; one category; all five categories; `excludeUnclassified` alone; a 500-character `search`) and invalid ones to `src/contracts/examples/invalid/` (`other` as a category; a repeated category; a sixth category entry; a 501-character `search`; an unknown property in `filters`; a `search` that is not a string), per [contracts/filter-state.md](contracts/filter-state.md) "Examples to add"
- [X] T003 [P] Extend `ET/host-session.test.ts` and `ET/contracts.test.ts`: a `webview/saveGraphView` with `filters` is stored and returned in the next `host/graphView`; it is cleared when the scan status says `no_workspace`; the filters are kept when new results arrive; no payload is passed to the logger (a logger spy sees only the message type and reason); the invalid examples of T002 are rejected and the valid ones accepted. These start red, because the schema of T004 does not yet allow `filters`, and pass once it does; the host itself needs no change, because it stores the view without reading it (research R5)
- [X] T004 In `SCHEMA/webview-message.schema.json` add the optional `GraphViewPayload.filters` object with data-model.md `FilterState.categories` (the five categories, no repeats), `FilterState.excludeUnclassified` and `FilterState.search`, all optional, no other properties; run `npm run contracts:generate`; set protocol 1.7 in `src/contracts/src/index.ts` and `CORE/Protocol/ProtocolVersions.cs`; update every existing test that names the version (`tests/extension-unit/contracts.test.ts`, `ET/host-session.test.ts`, `ET/message-router.test.ts`, `UT/ScanProtocolTests.cs`, `UT/RequestDispatcherTests.cs`, and the test-side analyzer runner); run `npm run contracts:check`
- [X] T005 Extend the fixtures in `tests/fixtures/attribution/` and `tests/fixtures/classification/` so that between them they hold: every one of the six categories; unclassified dependencies, resolved and unresolved; two dependencies with the same name; evidence paths that differ only in letter case or slash; a dependency with evidence in several files and in several applications; one with no address; an application with no dependencies; a setting not yet grouped into a dependency; and a planted canary secret in a value that is masked. Add `WT/filter-fixture.ts` to build matching results and a `GraphDescription` for the Webview tests, reusing `WT/graph-fixture.ts` and `WT/view-fixtures.ts`; update the expected files and READMEs the fixtures already have *(Done as `WT/filter-fixture.ts`, which builds every one of these cases in code; the analyzer's own fixtures were left as they are, because filtering works on the results and not on the scan, and changing them would change the analyzer's expected output. The end-to-end test in T032 drives the host by messages.)*

**Checkpoint**: Protocol 1.7 builds, the host remembers filters, and every existing test passes.

---

## Phase 3: User Story 1 - Narrow the graph to the categories I care about (Priority: P1) 🎯 MVP

**Goal**: Turning on categories shows only those dependencies, in the graph and the list, with the indication, the count and one reset; no node moves.

**Independent Test**: Scan a fixture holding all six categories, turn on one category and then two, and confirm only those are drawn and every shown node is where it was; reset and confirm the full graph returns.

### Tests for User Story 1

- [X] T006 [P] [US1] Write `WT/filters.test.ts` for data-model.md Shown set and Rules, category part only: with no `FilterState.categories` every dependency is shown; with some on only those categories; Other / Unclassified is never shown while a category is on; applications are hidden when no shown dependency connects to them and all are shown, including one with no dependencies, when nothing is active; the counts (shown, total, applications hidden); `active` is false only for the initial state; the rows of the [spec's FR-005 table](spec.md) that need no search or option; a category absent from the results is reported as having none
- [X] T007 [P] [US1] Write `WT/filter-bar.test.tsx` for [contracts/filter-controls.md](contracts/filter-controls.md) "Layout", "Indication" and "Empty states", categories only: a `role="search"` group named "Search and filters"; a "Category" fieldset with a checkbox for each of the five categories, labelled with the category's name; "(none)" after a category with no dependencies; toggling calls `onChange` at once; the line says "Showing all n dependencies." or "Showing m of n dependencies. Category: …" with applications hidden; the reset is `aria-disabled` while nothing is active and clears the categories when used; the group is absent when there are no results
- [X] T008 [P] [US1] Write `WT/graph-filtered.test.tsx` (React Flow stubbed as in `WT/flow-stubs.ts`): only shown nodes and the lines between them are given to React Flow; every shown node has the position it has without a filter; a node the developer moved keeps its place while hidden and has it again after the reset; a filter change never calls `setViewport` and does not re-open the view; **Fit to view** is asked to frame only shown nodes; nothing shown gives "No dependencies match." with a reset button; the legend lists only categories that are shown (FR-017, SC-010)
- [X] T009 [P] [US1] Write `WT/results-filtered.test.tsx` for the list view: the same shown set hides applications and dependency entries in `ApplicationsView`, Shared and Unattributed; entries "not yet organised" are hidden while a category is on and count in neither number (research R10, FR-015); the same indication, reset and empty message in the same words as the graph; filters are kept when switching between graph and list
- [X] T010 [P] [US1] Extend `WT/graph-view-state.test.tsx` and `WT/App.test.tsx`: `ViewState` holds `filters`; `host/graphView` with `filters` is applied, so the controls and the graph show them (FR-016); the initial and reset state has no `filters`; a category change sends `webview/saveGraphView` at once with the new `filters` and everything else unchanged; a finished scan's pruning keeps the filters; a filter change sends only `webview/saveGraphView`, never a scan, an open or a file read (FR-006); while a scan is running, failed or cancelled the filters still work on the results being shown

### Implementation for User Story 1

- [X] T011 [US1] Implement `GRAPH/filters.ts` per data-model.md Shown set, Rules and `FilterState.categories`: the `FilterState` type, the initial state, `isActive`, and `shownSet(graph, filters)` returning the shown dependency and application ids, the counts, and what is hidden; category and application rules only for now, with the search index and the unclassified option left to Stories 2 and 3
- [X] T012 [US1] In `GRAPH/view-state.ts` hold `filters` in `ViewState` (the generated `GraphViewPayload` already has it) with `withFilters` and `resetFilters`, dropping an empty `filters` so that the initial state has none
- [X] T013 [US1] Implement `GRAPH/FilterBar.tsx` per [contracts/filter-controls.md](contracts/filter-controls.md): the group, the category checkboxes with "(none)", the indication line and the reset; add its styles to `GRAPH/graph.css` using VS Code theme variables only, with the active mark not by colour alone; render it in `WEB/App.tsx` above the graph and the list whenever there are results
- [X] T014 [US1] In `GRAPH/GraphCanvas.tsx`, `GRAPH/GraphView.tsx`, `GRAPH/Legend.tsx` and `GRAPH/spoken.ts`: arrange the whole graph, give React Flow only the shown nodes and lines, have the "shown afresh as nodes come and go" rule watch the whole graph's ids and not the shown ones, and describe and list only what is shown (research R2); add the "No dependencies match." state to `GRAPH/PanelMessage.tsx` or beside the canvas
- [X] T015 [US1] In `RESULTS/ResultsList.tsx` and `RESULTS/ApplicationsView.tsx` apply the shown set to the list, with the same indication, reset and empty message (FR-015); in `WEB/App.tsx` compute the shown set once and give it to both views, and save a category change at once

**Checkpoint**: User Story 1 works on its own: a developer can narrow both views by category, without anything moving.

---

## Phase 4: User Story 2 - Find a dependency by name, address or file (Priority: P1)

**Goal**: Typing part of a name, address or path shows only the dependencies that match, combined with the categories.

**Independent Test**: In a fixture with known hosts and paths, search a name, a host fragment and a path fragment in turn and confirm exactly the expected dependencies remain; combine with a category and confirm both apply; search the planted secret and find nothing.

### Tests for User Story 2

- [X] T016 [P] [US2] Extend `WT/filters.test.ts` with the search index of data-model.md Search index and `FilterState.search`: name, the one address the inspector shows (none for a dependency with none), and every evidence path in any application or none; relative paths, the folder's name not searched; `\` and `/` alike; case ignored; spaces at the ends ignored and only spaces is no search and not active; the text is a fragment, so `.*` and `(` match themselves and words are not split; an application's name is not matched; a masked value and the planted canary are not found; the search rows of the FR-005 table; text longer than 500 is cut to 500; applications with no shown dependency are hidden by a search; entries not yet organised match on label, value and path; and one table-driven test over every subset of the five categories, with and without a search, on the fixture, against a plain restatement of the rules (SC-001)
- [X] T017 [P] [US2] Extend `WT/filter-bar.test.tsx`: an `input type="search"` named "Search dependencies" with `maxLength` 500; typing updates what is shown at once; pasting 600 characters keeps 500; the indication shows the text as typed, in full, as plain text (including `<script>` and `&amp;`); "No dependencies match." offers the reset for a search that finds nothing
- [X] T018 [P] [US2] Write `WT/filter-search.test.tsx` with fake timers: typing sends `webview/saveGraphView` once, 300 ms after the last character, and not per character; a category change in the same moment is sent at once with the text typed so far; a `host/graphView` with `filters.search` fills the box and filters the graph and the list

### Implementation for User Story 2

- [X] T019 [US2] In `GRAPH/inspect.ts` move the choice of the one address the inspector shows into an exported function, and use it from both; in `GRAPH/filters.ts` add `buildSearchIndex(results)` per data-model.md Search index (built from `organise()` output, once per set of results) and the search part of `shownSet`, limiting `FilterState.search` to 500 characters with one exported constant (research R1, R4)
- [X] T020 [US2] In `GRAPH/FilterBar.tsx` add the search input; in `WEB/App.tsx` build the index with `useMemo` over the results, and send a search change after a 300 ms pause (research R5), with the indication showing the text; make the list view use the same index

**Checkpoint**: User Stories 1 and 2 work: a developer can narrow by category and find by text.

---

## Phase 5: User Story 4 - Keep my place when the filters change (Priority: P1)

**Goal**: The selection and the inspector never describe what the graph does not show, and keyboard and spoken descriptions follow what is shown.

**Independent Test**: Select a dependency of one category, filter to another, and see it deselected with the inspector closed and the reason given; reset and see the graph and inspector consistent.

### Tests for User Story 4

- [X] T021 [P] [US4] Write `WT/filter-selection.test.tsx`: a selected dependency that stays shown stays selected with its inspector unchanged and the graph unmoved; one that is hidden is deselected, its inspector closes and "Selection cleared because of the filter." is shown in the indication line until the next change and announced (FR-012); a selected application stays while a shown dependency connects to it and is otherwise deselected; a change that hides nothing changes nothing; a reset does not bring the selection back; focus moves from the inspector to the graph, and stays on a filter control that was used; new results that leave the selected node hidden by the filters clear it with the same message, and a node the results took away is handled as in Feature 6; `inspectorScroll` is dropped with the selection
- [X] T022 [P] [US4] Write `WT/graph-filtered-keys.test.tsx`: arrow keys skip hidden nodes (also extend `WT/graph-navigate.test.ts` for positions of only the shown nodes); the tab stop is never a hidden node; the spoken description of a node lists only connections to shown nodes; focus on a node that becomes hidden moves to the graph; hidden nodes are not in the accessibility tree (FR-013)

### Implementation for User Story 4

- [X] T023 [US4] In `WEB/App.tsx` and `GRAPH/view-state.ts` apply the selection rule of research R3 after any change of filters or results: if the selected id is not in the shown set, `select(state, undefined)`, show it in the indication line until the next change and announce it in the polite region, and keep focus per FR-012 using the existing graph focus holder
- [X] T024 [US4] In `GRAPH/GraphCanvas.tsx` give `neighbour()` and the tab stop only the shown positions, and in `GRAPH/spoken.ts` only the shown lines; keep `selected` valid only for a shown node

**Checkpoint**: User Stories 1, 2 and 4 work: filtering never leaves the view contradicting itself.

---

## Phase 6: User Story 3 - Include or leave out unclassified dependencies (Priority: P2)

**Goal**: One control leaves unclassified dependencies out of both views and brings them back.

**Independent Test**: In a fixture with classified and unclassified dependencies, turn the option off and on, with and without a category and a search.

### Tests for User Story 3

- [X] T025 [P] [US3] Extend `WT/filters.test.ts` and `WT/results-filtered.test.tsx` for `FilterState.excludeUnclassified`: the option rows of the FR-005 table; the number it hides is counted only while no category is on; entries not yet organised follow it; the reset restores it; extend the table-driven test of T016 with the option, so that every combination of categories, option and search is covered (SC-001)
- [X] T026 [P] [US3] Extend `WT/filter-bar.test.tsx`: the checkbox "Include Other / Unclassified" is checked at first; it says "(none)" when the results hold none; while a category is on it stays shown with its setting and says "Not shown while a category is on."; the indication says "Unclassified: left out (n hidden)"; a change is saved at once

### Implementation for User Story 3

- [X] T027 [US3] In `GRAPH/filters.ts`, `GRAPH/FilterBar.tsx` and `RESULTS/ResultsList.tsx` add the option per data-model.md `FilterState.excludeUnclassified`, its note and its count in the indication

**Checkpoint**: User Stories 1 to 4 work.

---

## Phase 7: User Story 5 - Use every control with a keyboard, a screen reader and any theme (Priority: P1)

**Goal**: Every control is named, operable, announced and readable in every theme, and categories are readable without colour.

**Independent Test**: With only a keyboard operate every control; switch through the four themes; view the graph without colour and name every category.

### Tests for User Story 5

- [X] T028 [P] [US5] Write `WT/filter-bar-a11y.test.tsx`: every control has an accessible name and exposes its state; the tab order is the search, the categories in the legend's order, the unclassified option, the reset, then the graph as one stop; the reset stays present, keeps focus and is `aria-disabled` while unavailable; the reset in the empty message moves focus to the search when used; the polite live region says "Showing m of n dependencies" once, 300 ms after typing stops and not per character, and at once for a category change; the empty message is announced when it appears; no announcement moves focus (FR-018, FR-019)
- [X] T029 [P] [US5] Write `WT/filter-categories.test.tsx`: for each of the six categories its name appears as text in the filter (the five that can be turned on), in the legend and on its node, and the swatch is hidden from assistive technology (FR-021)

### Implementation for User Story 5

- [X] T030 [US5] In `GRAPH/FilterBar.tsx`, `GRAPH/graph.css` and `WEB/App.tsx` implement the focus, live-region and announcement timing of [contracts/filter-controls.md](contracts/filter-controls.md); lay out the bar so that it wraps at 320 px, never scrolls sideways, never takes the graph below 320 px high, and holds up with text enlarged to 200% (units in `rem`, no fixed heights); colours only from VS Code theme variables
- [X] T031 [US5] Try it in real VS Code now (quickstart.md rows 14 to 18, with the unclassified option included): Tab through every control, read the live region, measure the contrast of text, borders, focus indicators and marks from computed styles in light, dark and both high-contrast themes against the ratios in SC-007, view the graph in greyscale, narrow it to 320 px and enlarge text to 200%; fix what fails, with a test, and record the figures in `specs/008-search-filters-usability/evidence/validation.md`

**Checkpoint**: All five stories work.

---

## Phase 8: Polish & cross-cutting

- [X] T032 [P] Add a test to `tests/extension-e2e/walking-skeleton.test.ts`: with a secret-bearing fixture scanned, send `webview/saveGraphView` with the planted canary as `filters.search` (these tests drive the host by messages and cannot type into the page); the log holds no canary; what the host remembers about the filters holds only the categories, the option and that text (SC-009); a new `webview/ready` after the panel is closed brings the filters back in `host/graphView` (FR-016). That the canary matches nothing is tested in T016
- [X] T033 [P] Extend `scripts/measure-graph.ts` to time a category change and a typed character in a 200-node and a 1,000-node graph, from the change to the graph drawn; record the figures and machine in `specs/008-search-filters-usability/evidence/performance.md`; fix before continuing if over 200 ms or 1 s (SC-004, SC-005)
- [X] T034 [P] Write the user guide `docs/search-and-filters.md` (the controls, how they combine, what search matches, selection and the inspector, the list view, what is remembered and for how long), link it from `README.md`, and correct `docs/dependency-graph.md`, which says you cannot search or filter, and `docs/dependency-inspector.md`, which should say that a filter can also clear the selection and close the inspector (FR-023)
- [X] T035 [P] Write `docs/adr/0008-search-and-filters.md`: filtering in the Webview, the whole graph arranged and only the shown drawn, filters held in host memory, the search text never logged, and protocol 1.7; and record the reading of Constitution III for the typed search text, which is the developer's own, held in memory only and never logged (research R6)
- [X] T036 Run `npm run check`, `npm test`, `npm run package` and `npm run package:verify`; confirm no new warnings or dependencies and that `EXT/panel/csp.ts` is unchanged
- [X] T037 Carry out every row of [quickstart.md](quickstart.md) "By hand, in real VS Code" and record each result, including any not run, in `specs/008-search-filters-usability/evidence/validation.md`
- [X] T038 Draft the update to the Notion "OutboundLens Architecture" page for the filter state held by the host and protocol 1.7, show it to the maintainer and write it once they approve; the feature is not complete until the page reflects it (Constitution IV)

---

## Dependencies & Execution Order

```text
Setup (T001)
  └─ Foundational (T002, T003 → T004, T005)
       └─ US1 (T006–T015)
            └─ US2 (T016–T020)
                 └─ US4 (T021–T024)
                      └─ US3 (T025–T027)
                           └─ US5 (T028–T031)
                                └─ Polish (T032–T038)
```

- **US2, US4 and US3** all extend `GRAPH/filters.ts`, `GRAPH/FilterBar.tsx` and `WEB/App.tsx`, so their implementation tasks are done one after the other; their tests can be written together.
- **US4** needs US1, and the search of US2 so that its tests cover both ways of hiding a node.
- **US3** is P2 and needs only US1, but it is done before US5 so that US5's tab order, announcements and contrast check include its control.
- **US5** goes last of the stories because it checks what the others built; its tests (T028, T029) can be written earlier.
- Polish needs all five.

## Parallel Examples

**Foundational**: T002 and T003 together (T003 stays red until T004).

**US1**: T006, T007, T008, T009, T010 (five test files), then T011 beside T012.

**US2**: T016, T017, T018.

**US4**: T021 and T022.

**US3**: T025 and T026.

**US5**: T028 and T029.

**Polish**: T032, T033, T034, T035.

## Implementation Strategy

1. **MVP**: Setup, Foundational and User Story 1. Stop and check: a developer can narrow both views by category, and nothing moves.
2. Add User Story 2, then User Story 4, so that search and selection are checked together.
3. Add User Story 3. It is P2 and small, and it comes before User Story 5 so that the last accessibility and contrast check covers every control.
4. Add User Story 5, and check keyboard, themes and contrast in real VS Code (T031) before polishing.
5. Polish, then the checks in VS Code.

Each checkpoint leaves a working extension. Commit only when the maintainer asks.
