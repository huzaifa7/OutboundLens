# Implementation Plan: Dependency Inspector and Source Navigation

**Branch**: `007-dependency-inspector` | **Date**: 2026-12-11 | **Spec**: [spec.md](spec.md)

**Input**: Feature specification from `/specs/007-dependency-inspector/spec.md`

## Summary

Selecting a dependency on the graph opens an inspector listing everything the scan found about it, grouped by the applications that have it, and every item opens its file beside the view.

The scan already returns all of it, so the analyzer discovers nothing new. The work is: a pure function in the Webview that arranges one dependency's evidence; an inspector component beside or below the graph; and, in the extension host, opening configuration as well as code, choosing the editor column, and noticing that a file has changed since the scan.

## Technical Context

**Language/Version**: TypeScript 5 (extension host and Webview); C# / .NET 10 (one version constant)

**Primary Dependencies**: Existing only: VS Code API, React 19, `@xyflow/react`. No new dependencies

**Storage**: None. View state and file fingerprints are held in the extension host's memory

**Testing**: Vitest (extension and Webview units, jsdom), VS Code integration and end-to-end tests, xUnit, `scripts/measure-graph.ts` for timing

**Target Platform**: VS Code on Windows, macOS and Linux

**Project Type**: VS Code extension with a local .NET analyzer and a Webview

**Performance Goals**: Inspector updates within 200 ms for 100 evidence items in a 200-node graph (SC-004), and within 1 s for 500 (SC-009). Fingerprinting adds no more than 10% to scan time

**Constraints**: Local only; masked text only; the Webview sends identifiers, never paths; usable from 320 px wide; keyboard and four themes

**Scale/Scope**: Hundreds of evidence items per dependency; all listed

## Constitution Check

| Principle | Check | Before research | After design |
|---|---|---|---|
| I — Product integrity | No new node or edge kinds; class and method appear only as evidence in the inspector, which the principle allows | Pass | Pass |
| II — Evidence-based | Shows locations, status and how each link was made; no callers or runtime claims; "not known" instead of guesses | Pass | Pass |
| III — Local-first, security | Masked text, plain rendering; only held evidence files can be opened; fingerprints are never logged, stored or sent | Pass | Pass |
| IV — Architecture | The Webview arranges results and reads no files; the host reads evidence files to compare them; protocol versioned (1.6). Recorded in an ADR | Pass | Pass |
| V — Test-first | Every part below is written test-first | Pass | Pass |
| VI — Quality | No new dependencies; keyboard, screen reader, themes; timing measured | Pass | Pass |
| VII — Governance | Scope limited to Feature 6 | Pass | Pass |

No exceptions.

## Design

### Webview

- `graph/inspect.ts`: results + dependency id → [Inspection](data-model.md#inspection).
- `graph/Inspector.tsx`: renders it to the [view contract](contracts/inspector-view.md).
- `graph/GraphView.tsx`: shows the inspector for a dependency and the selection bar for an application; lays out canvas and inspector in one grid that changes at 900 px.
- `graph/view-state.ts`: remembers the inspector's scroll; selecting something else drops it.
- `results/evidence-text.ts`: the wording of references, moved out of `DependencyEntry.tsx` so both views share it.
- `results/DependencyEntry.tsx`: configuration entries get an open action.

### Extension host

- `scan/open-source.ts`: finds either kind of finding; takes `placement` and `keepFocus`; refuses a path that a link takes outside the workspace; offers a new scan when a file cannot be opened; warns when it has changed.
- `scan/editor-column.ts`: which column to open in, as a pure function of the open groups.
- `scan/file-fingerprints.ts`: fingerprints evidence files as results arrive.
- `scan/scan-controller.ts`: keeps fingerprints with the results they belong to; looks findings up by id.
- `panel/panel.ts`: says which column OutboundLens is in.

### Contracts

Protocol 1.6, [source navigation](contracts/source-navigation.md): `placement` and `keepFocus` on `webview/openSource`; `inspectorScroll` on the graph view. The analyzer's version constant follows.

## Project Structure

### Documentation (this feature)

```text
specs/007-dependency-inspector/
├── spec.md
├── plan.md
├── research.md
├── data-model.md
├── quickstart.md
├── contracts/
│   ├── inspector-view.md
│   └── source-navigation.md
├── checklists/requirements.md
└── tasks.md             # /speckit-tasks
```

### Source Code (repository root)

```text
src/contracts/schemas/webview-message.schema.json   # 1.6 fields
src/contracts/examples/                             # valid and invalid examples
src/extension/src/scan/open-source.ts               # extended
src/extension/src/scan/editor-column.ts             # new
src/extension/src/scan/file-fingerprints.ts         # new
src/extension/src/scan/scan-controller.ts           # extended
src/extension/src/panel/panel.ts                    # extended
src/extension/src/extension.ts                      # wires the editor, warning and fingerprints
src/webview/src/graph/inspect.ts                    # new
src/webview/src/graph/Inspector.tsx                 # new
src/webview/src/graph/GraphView.tsx                 # extended
src/webview/src/graph/view-state.ts                 # extended
src/webview/src/graph/GraphCanvas.tsx               # keeps the selected node in view
src/webview/src/graph/graph.css                     # inspector layout
src/webview/src/App.tsx                             # extended
src/webview/src/results/evidence-text.ts            # new, moved text
src/webview/src/results/DependencyEntry.tsx         # extended
src/analyzer/.../Protocol/ProtocolVersions.cs       # 1.6
tests/extension-unit/  tests/webview-unit/  tests/extension-integration/  tests/extension-e2e/
docs/dependency-inspector.md                        # new, user guide
docs/adr/0007-dependency-inspector.md               # new
scripts/measure-graph.ts                            # inspector timing
```

**Structure Decision**: The existing layout. The inspector belongs with the graph, which is the only way to reach it.

## Order of work

1. Contracts (protocol 1.6).
2. User Story 1: `inspect`, the inspector, the layout. Useful on its own: it gives file and line.
3. User Story 2: opening both kinds of evidence, the column, Space; then the changed-file warning; then the list view. Check focus in real VS Code as soon as Space works (research R7).
4. User Story 3: how each application is linked, shared and unattributed evidence.
5. Documentation, ADR, timing, checks in VS Code.

## Risks

| Risk | Response |
|---|---|
| Focus may leave the Webview even with `preserveFocus` | Try it in real VS Code early; if it does, ask the Webview to take focus back |
| The host does not learn that a warning has left the screen | Found to be so in real VS Code. The warning is given every time, and VS Code replaces an identical one instead of stacking it (research R6) |
| The narrower canvas hides the selected node when the inspector opens | Pan the least needed; tested |
| Fingerprinting slows a large scan | It runs beside the scan, a few files at a time, and only for files with evidence; measured |

## Complexity Tracking

No violations.
