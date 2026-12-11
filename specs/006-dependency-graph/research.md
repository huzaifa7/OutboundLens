# Research: Interactive Dependency Graph (Feature 5)

**Date**: 2026-12-11 | **Spec**: [spec.md](spec.md)

## Spike

The product requirements approve React Flow and ELK.js "subject to a small technical spike". The spike ran in a scratch folder outside the repository: custom nodes, solid and dashed edges, fit to view, under a policy like the panel's (`default-src 'none'`, nonce-only scripts, no inline styles), in headless Microsoft Edge on the development machine (Windows 11).

| Applications / dependencies | Edges | Rendered | Policy violations |
|---|---|---|---|
| 10 / 50 | 63 | 200 ms | none |
| 30 / 170 | 213 | 161 ms | none |
| 50 / 1,000 | 1,250 | 398 ms | none |

Nodes were focusable and carried their accessible label. The layout used was a simple two-column calculation taking under 1 ms. Pan, zoom and selection response times were **not** measured meaningfully; they are measured during implementation (R12).

## R1 — Graph rendering: React Flow

- **Decision**: `@xyflow/react` 13.1.0 (React Flow), pinned in the dependency register.
- **Rationale**: Approved by the product requirements. MIT; all its dependencies are MIT, ISC or BSD-3-Clause, all on the allow-list. `npm audit` reports nothing. Works under the panel's policy unchanged: it injects no style elements. Adds about 250 kB to the minified Webview bundle.
- **Risk**: 13.1.0 was published on 2026-12-10. If it misbehaves, 13.0.3 (2026-11-23) is the fallback.
- **Alternatives**: Drawing SVG by hand (pan, zoom, dragging and focus would all be ours to build and test).

## R2 — Layout: our own, not ELK.js

- **Decision**: A small pure function in the Webview places the nodes. ELK.js is not adopted.
- **Rationale**:
  1. `elkjs` 0.12.2 is licensed `EPL-2.0 OR GPL-3.0-or-later`. Neither is on the allow-list, so `dependency-review` would block it without a recorded exception.
  2. The layout the spec asks for needs no graph-layout algorithm: applications in a column on the left, dependencies on the right ordered by category. Lines only run left to right.
  3. Keeping moved nodes fixed while arranging the rest around them (FR-029) is a few lines when we choose the slots ourselves, and awkward to express to a layout engine.
  4. It is deterministic, synchronous and easy to test, with no worker or bundle cost.
- **Consequence**: No crossing minimisation beyond ordering. Recorded as ADR 0006; the architecture reference, which names ELK.js, needs updating (Constitution IV).
- **Alternatives**: ELK.js with a licence exception; `@dagrejs/dagre` (MIT, but cannot group by category or keep nodes fixed without workarounds).

## R3 — How the arrangement works

- Applications: one column at the left, ordered by name, then identifier.
- Dependencies: to the right of a wide gap, ordered by category (HTTP/API, Database, Messaging, Cache, Storage, Other), then name, then identifier. They fill columns top to bottom; the column height grows with the square root of the count so that a large graph stays roughly screen-shaped. A category may continue into the next column but stays contiguous, with extra space between categories.
- Fixed node size, so nothing needs measuring before placement.
- A moved node keeps its position. Automatic nodes take the slots in order, skipping any slot that a moved node overlaps.

## R4 — Large graphs and far zoom (FR-027)

- **Decision**: Below a zoom level of 0.5, nodes are drawn without text (class change, no re-layout). The label for a selected, hovered or focused node is shown in a React Flow `NodeToolbar`, which stays at screen size whatever the zoom. Minimum zoom is lowered to 0.02 so 1,000 nodes fit. *Revised after validation in VS Code: the graph no longer opens below 0.5, because on a laptop-sized panel even 29 nodes were drawn without names (FR-035). 0.02 is still reached by Fit to view.*
- **Rationale**: Text inside a scaled node would be unreadable at that size even if drawn.
- **Alternatives**: `onlyRenderVisibleElements` (no help when everything is visible).

## R5 — Keyboard model (FR-021, SC-006)

- **Decision**: The graph is one tab stop. Inside it, arrow keys move focus between nodes (up and down within a column, left and right between columns), Enter or Space selects, Escape clears, Shift+arrows move the focused node, Ctrl+arrows pan, `+` / `-` zoom, `0` fits. Zoom, fit, reset, re-arrange and clear selection also have buttons. React Flow's own keyboard handling is switched off.
- **Rationale**: React Flow's default makes every node a tab stop, which is 1,000 presses to get past a large graph.
- **Alternatives**: React Flow's defaults.

## R6 — Keeping the earlier graph during a new scan (FR-028)

- **Decision**: The extension host, not the Webview, keeps the earlier results. When a scan starts and the held results contain at least one application or dependency, the new scan's batches are collected separately and not sent. If it completes (fully or partially) they replace the held results in one `reset` message. If it fails or is cancelled they are discarded. The status carries `showingEarlierResults: true` while the Webview is showing earlier results.
- **Rationale**: The Webview is destroyed whenever the panel is hidden, so it cannot hold them. Graph, list view and "open source" stay consistent because there is one set of held results.
- **Consequence**: During a re-scan the **list view** also keeps showing the earlier results instead of filling up live. A first scan behaves as today. Cancelling a re-scan discards what it had found. Spec FR-028 states all of this.
- **Alternatives**: Sending both sets and letting the list stream the new one (two sets of results to open files from, and a graph that disagrees with the list beside it).

## R7 — Where moved nodes, selection and zoom are kept

- **Decision**: In extension host memory, sent back to the Webview when it loads. Never in `setState` or on disk.
- **Rationale**: Survives hiding and closing the panel, is forgotten when VS Code closes (spec assumption), and keeps to the existing rule that nothing about a scan is written to storage. It holds only identifiers and numbers.
- **Alternatives**: `acquireVsCodeApi().setState` (written to disk by VS Code; lost when the panel is closed).

## R8 — Telling an unsupported repository apart (FR-019)

- **Decision**: The analyzer adds `projectFilesFound` to the scan summary. Unsupported means a complete scan with no C# project files, no source files and no configuration files.
- **Rationale**: The summary has the other two counts already. Without this one, a repository of library projects could be called unsupported.
- **Alternatives**: Guessing from applications and projects needing review (misses libraries).

## R9 — Direct and indirect lines (FR-030)

- **Decision**: Derived in the Webview from existing attribution records. A pair is **direct** if any record has `via` of `own` or `included` and no `matchedBySettingName`; otherwise **indirect**.
- **Rationale**: No analyzer or contract change needed.

## R10 — Contract version

- **Decision**: Protocol 1.4 → 1.5. Everything added is optional or new: `showingEarlierResults`, `projectFilesFound`, and the two view-state messages.

## R11 — Testing React Flow

- **Decision**: Graph building and layout are pure functions tested directly. Components are tested in the existing jsdom harness with small stubs for `ResizeObserver` and `DOMMatrixReadOnly`. Dragging and real rendering are checked by hand and by the editor test that the panel stays alive.
- **Rationale**: No new test dependency.

## R12 — Performance measurement (SC-004, SC-005)

- **Decision**: A script in `scripts/` builds the real graph component with generated results and drives it in an installed Chromium-based browser over its debugging protocol (as the spike did), measuring appearance, selection, pan and zoom at 200 nodes and 1,000 dependencies. Run by hand; results recorded in `evidence/`.
- **Rationale**: jsdom cannot measure rendering. No new dependency, and no timing assertions that would be flaky in CI.
- **Alternatives**: Adding Playwright (large dependency for one measurement).
