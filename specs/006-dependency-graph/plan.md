# Implementation Plan: Interactive Dependency Graph (Feature 5)

**Branch**: `006-dependency-graph` | **Date**: 2026-12-11 | **Spec**: [spec.md](spec.md)

**Input**: Feature specification from `/specs/006-dependency-graph/spec.md`

## Summary

Make a graph the panel's primary view: applications on the left, external dependencies on the right grouped by category, solid or dashed lines for direct or indirect evidence. The Webview derives a graph description from the results it already receives, arranges it with a small layout function of our own and draws it with React Flow. The extension host gains two things: it keeps the earlier results while a new scan runs, and it remembers moved nodes, selection and zoom in memory. The analyzer changes only by counting project files, so an unsupported repository can be recognised.

## Technical Context

**Language/Version**: TypeScript 6 (extension host, Webview, contracts); C# on .NET 10 (analyzer, one summary field)

**Primary Dependencies**: React 19; **new**: `@xyflow/react` 13.1.0 (MIT). ELK.js is not adopted ([research R2](research.md))

**Storage**: None. Results and view state are held in extension host memory only

**Testing**: Vitest (webview-unit with jsdom, extension-unit), xUnit v3 (analyzer), VS Code integration and e2e suites

**Target Platform**: VS Code desktop on Windows and Linux (CI), Webview under the existing nonce-based content security policy, unchanged

**Project Type**: VS Code extension with a React Webview and a .NET analyzer process

**Performance Goals**: Provisional (SC-004): 200 nodes appear within 3 s; select, pan and zoom respond within 200 ms. 1,000 dependencies stay usable, with a recorded baseline (SC-005). The spike drew 1,050 nodes in about 0.4 s

**Constraints**: No network access; no weakening of the security policy; nothing about a scan written to disk; keyboard-operable; light, dark and high-contrast themes

**Scale/Scope**: Typical repositories up to 10 applications and 50 dependencies; designed to hold 1,000 dependencies

## Constitution Check

*GATE: checked before research and again after design. Both pass.*

| Principle | Check | Result |
|---|---|---|
| I — Product integrity | Exactly two node types; lines only from attribution records; nothing about classes, projects or packages | Pass |
| II — Evidence-based analysis | Status shown on nodes, indirect evidence shown on lines, and the view says a line is not proof of a call | Pass |
| III — Local-first privacy and security | Only already-masked text, rendered as text; security policy unchanged (verified in the spike); no remote loading; view state holds identifiers and numbers, in memory | Pass |
| IV — Architectural discipline | Graph description derived in the Webview from results; layout is presentation only; host keeps authoritative results; contract change is versioned and validated; **ELK.js replaced by our own layout, recorded as ADR 0006** | Pass |
| V — Test-first engineering | Tests precede code; description and layout are pure functions | Pass |
| VI — Quality | New dependency vetted (licence, advisories) and added to the register; keyboard model, themes, text beside colour; performance measured | Pass |
| VII — Governance | Scope limited to Feature 5; inspector, search, filters, persistence and export excluded | Pass |

No exceptions are requested.

**Follow-up outside the repository**: the architecture reference in Notion names ELK.js for layout; it needs updating to match ADR 0006.

## Project Structure

### Documentation (this feature)

```text
specs/006-dependency-graph/
├── spec.md
├── plan.md
├── research.md
├── data-model.md
├── quickstart.md
├── contracts/
│   ├── protocol-1.5.md
│   └── graph-view.md
├── checklists/requirements.md
└── tasks.md             # created by /speckit-tasks
```

### Source Code (repository root)

```text
src/contracts/schemas/
├── scan-summary.schema.json          # + projectFilesFound
└── webview-message.schema.json       # + showingEarlierResults, two messages

src/analyzer/src/
├── OutboundLens.Analyzer.Core/       # summary field, protocol 1.5
└── OutboundLens.Analyzer.Attribution/ # reports the number of project files

src/extension/src/
├── scan/scan-controller.ts           # keeps earlier results during a re-scan
└── panel/
    ├── graph-view-store.ts           # new: view state in memory
    ├── host-session.ts               # sends and receives it
    └── message-router.ts             # allow-list

src/webview/src/
├── App.tsx                           # Graph / List switch
├── bridge.ts                         # allow-list
├── graph/                            # new
│   ├── describe.ts                   # results → GraphDescription
│   ├── arrange.ts                    # GraphDescription + moved → positions
│   ├── navigate.ts                   # which node an arrow key goes to
│   ├── spoken.ts                     # node descriptions
│   ├── panel-state.ts                # which state to show
│   ├── GraphView.tsx                 # states, canvas, selection bar
│   ├── GraphCanvas.tsx               # React Flow
│   ├── Nodes.tsx
│   ├── Toolbar.tsx
│   ├── Legend.tsx
│   └── graph.css
└── results/                          # list view gains focus targets

scripts/measure-graph.ts              # new: performance measurement
tests/{webview-unit,extension-unit,scripts-unit,analyzer-unit,analyzer-integration}/
docs/dependency-graph.md              # new: user guide
docs/adr/0006-dependency-graph.md     # new
docs/dependencies.md                  # + @xyflow/react
```

**Structure Decision**: The existing monorepo. All graph code sits in one new Webview folder, with the logic in plain functions separate from the React Flow components, so it can be tested without a browser and the drawing library can be replaced without touching it.

## Order of work

1. Contracts (protocol 1.5).
2. User Story 1: describe, arrange, canvas, node shapes, line styles, Graph / List switch.
3. User Story 2: category colours, status badges, far zoom, legend, themes.
4. User Story 3: selection, toolbar, keyboard, remembered view state.
5. User Story 4: the analyzer's C# project count, panel states and keeping the earlier graph.
6. Documentation, ADR, performance measurement, checks by hand.

## Risks

| Risk | Handling |
|---|---|
| React Flow 13.1.0 is one day old | Fall back to 13.0.3 |
| React Flow is awkward to test in jsdom | Logic lives in pure functions; components need two small stubs |
| Pan and zoom speed at 1,000 nodes is unmeasured | Measure early, in User Story 1; the far-zoom drawing (no text) reduces the work |
| Many crossing lines on dense graphs | Selection fades unrelated lines; filtering is Feature 7 |
| Re-scan behaviour changes the list view too | Stated in [research R6](research.md); existing tests of live results apply to first scans |

## Complexity Tracking

No violations.
