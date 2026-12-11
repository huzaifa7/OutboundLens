# Implementation Plan: Search, Filters and Graph Usability

**Branch**: `008-search-filters-usability` | **Date**: 2026-12-11 | **Spec**: [spec.md](spec.md)

**Input**: Feature specification from `/specs/008-search-filters-usability/spec.md`

## Summary

A developer narrows the graph, and the list view, with category filters, an option to leave out unclassified dependencies, and a text search over name, address and file path. The graph says what is active, how many dependencies are shown, and offers one reset.

The scan already holds everything needed, so the analyzer discovers nothing new. The work is: a pure function in the Webview that decides which nodes are shown; a filter bar; a graph canvas that draws only the shown nodes but keeps every node's place; the same filter applied to the list; selection and inspector rules when a filter hides the selected node; and a small extension of the remembered view so the filters survive the panel being closed and reopened.

## Technical Context

**Language/Version**: TypeScript 5 (extension host and Webview); C# / .NET 10 (one version constant)

**Primary Dependencies**: Existing only: VS Code API, React 19, `@xyflow/react`. No new dependencies

**Storage**: None. Filter state is held in the extension host's memory with the rest of the remembered view

**Testing**: Vitest (extension and Webview units, jsdom), VS Code integration and end-to-end tests, xUnit (version constant), `scripts/measure-graph.ts` for timing

**Target Platform**: VS Code on Windows, macOS and Linux

**Project Type**: VS Code extension with a local .NET analyzer and a Webview

**Performance Goals**: The graph updates within 200 ms of a filter change or typed character at 200 nodes (SC-004), and within 1 s at 1,000 nodes (SC-005)

**Constraints**: Local only; search sees only text the product displays; the host never logs the filters; usable from 320 px wide; keyboard, screen reader and four themes

**Scale/Scope**: Up to the 1,000 nodes Feature 5 is measured at, with hundreds of evidence paths per dependency

## Constitution Check

| Principle | Check | Before research | After design |
|---|---|---|---|
| I — Product integrity | Filters hide and show existing nodes. No node or edge kinds are added and no runtime claim is made | Pass | Pass |
| II — Evidence-based | Nothing is inferred; the shown set is a view of the held results | Pass | Pass |
| III — Local-first, security | Search matches only masked, displayed text and file paths. Filters are held in host memory only, never logged (research R6) | Pass | Pass |
| IV — Architecture | Filtering is Webview work on results it holds. The host only remembers the state. Protocol versioned (1.7). Recorded in an ADR | Pass | Pass |
| V — Test-first | Every part below is written test-first | Pass | Pass |
| VI — Quality | No new dependencies; keyboard, screen reader, themes with stated contrast ratios; timing measured | Pass | Pass |
| VII — Governance | Scope limited to Feature 7 (spec FR-023) | Pass | Pass |

No exceptions.

## Design

### Webview

- `graph/filters.ts`: pure. Results + [filter state](data-model.md#filter-state) → [shown set](data-model.md#shown-set): which dependencies and applications are shown, the counts, and what is hidden. Also builds the search index once per set of results.
- `graph/FilterBar.tsx`: the controls and the indication, per the [controls contract](contracts/filter-controls.md). Used above both views.
- `graph/GraphCanvas.tsx`: takes the whole graph and the shown ids. It arranges the whole graph, so no node moves, and draws, navigates and speaks only the shown ones. The "shown afresh as nodes come and go" rule watches the whole graph, not the shown set.
- `graph/spoken.ts`, `graph/Legend.tsx`: describe only the shown graph.
- `graph/view-state.ts`: holds the filter state; clears the selection when a filter hides it.
- `results/ResultsList.tsx`, `results/ApplicationsView.tsx`: apply the same shown set to the list, with the same indication and an empty message.
- `App.tsx`: owns the filter state, applies the selection rule, announces changes, and saves the state to the host after a short pause while typing.

### Extension host

- `panel/graph-view-store.ts`: no change in logic; it already holds the view in memory and clears it with the workspace. It now holds the filters too.

### Contracts

Protocol 1.7, [filter state](contracts/filter-state.md): an optional `filters` object on the existing graph view message. The analyzer's version constant follows.

## Project Structure

### Documentation (this feature)

```text
specs/008-search-filters-usability/
├── spec.md
├── plan.md
├── research.md
├── data-model.md
├── quickstart.md
├── contracts/
│   ├── filter-controls.md
│   └── filter-state.md
├── checklists/requirements.md
└── tasks.md             # /speckit-tasks
```

### Source Code (repository root)

```text
src/contracts/schemas/webview-message.schema.json   # 1.7: filters on the graph view
src/contracts/examples/                             # valid and invalid examples
src/webview/src/graph/filters.ts                    # new
src/webview/src/graph/FilterBar.tsx                 # new
src/webview/src/graph/GraphCanvas.tsx               # whole-graph layout, shown-only drawing
src/webview/src/graph/GraphView.tsx                 # extended
src/webview/src/graph/spoken.ts  Legend.tsx         # shown graph only
src/webview/src/graph/view-state.ts                 # filters and the selection rule
src/webview/src/graph/graph.css                     # filter bar, active state, themes
src/webview/src/results/ResultsList.tsx             # filtered
src/webview/src/results/ApplicationsView.tsx        # filtered
src/webview/src/App.tsx                             # state, announcement, debounced save
src/analyzer/.../Protocol/ProtocolVersions.cs       # 1.7
tests/webview-unit/  tests/extension-unit/  tests/extension-integration/  tests/extension-e2e/
docs/search-and-filters.md                          # new, user guide
docs/adr/0008-search-and-filters.md                 # new
docs/dependency-graph.md  README.md                 # remove "cannot search or filter", link the guide
scripts/measure-graph.ts                            # filter timing
```

**Structure Decision**: The existing layout. Filtering belongs with the graph and the list, which both show the results.

## Order of work

1. Contracts (protocol 1.7).
2. User Story 1: `filters.ts` for categories, the filter bar, the graph drawing only the shown nodes with every place kept. Useful on its own.
3. User Story 2: search, and its index.
4. User Story 4: the selection and inspector rule; keyboard and spoken descriptions.
5. User Story 3: the unclassified option, before User Story 5 so that the accessibility check covers every control.
6. User Story 5: accessible names, announcements, themes and contrast; measure in real VS Code.
7. Documentation, ADR, timing, remembering across a closed panel, checks.

## Risks

| Risk | Response |
|---|---|
| React Flow's "fit" and its own "show afresh" logic move the view when nodes are removed | The canvas is given only shown nodes for drawing but the whole graph for placing; the existing "show afresh" watches whole-graph ids; a test asserts the viewport is untouched by a filter change (R2) |
| Saving the whole view on each keystroke sends up to 5,000 moved nodes each time | The search text is saved after a 300 ms pause; category changes save at once (R5) |
| Filtering 1,000 nodes on each keystroke is slow | The search index is built once per results; each keystroke only scans it; timed at 200 and 1,000 nodes. If slow, the search text is applied deferred |
| Screen reader announces on every keystroke | The announcement is made after the same pause as the save (R7) |
| Contrast cannot be computed without VS Code's theme | Measured from computed styles in real VS Code in four themes, against stated ratios (R8) |

## Complexity Tracking

No violations.
