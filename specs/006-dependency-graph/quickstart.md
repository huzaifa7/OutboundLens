# Quickstart: Validating the Dependency Graph

How to show that Feature 5 works. Behaviour is defined in [contracts/graph-view.md](contracts/graph-view.md) and [data-model.md](data-model.md).

## Prerequisites

As in [docs/development.md](../../docs/development.md). From the repository root:

```powershell
npm run setup
npm run build
```

## Automated

```powershell
npm run check
npm test
npm run package
npm run package:verify
```

All pass. The webview-unit tests cover building the graph, arranging it, every panel state, selection, the controls, keyboard operation and safe rendering; the extension-unit tests cover keeping earlier results and the view state.

## By hand

Start the debugger with **Run OutboundLens (no other extensions, classification fixture)**, then run **OutboundLens: Scan Workspace**.

| # | Do | Expect | Covers |
|---|---|---|---|
| 1 | Look at the panel after the scan | Graph first; applications left, dependencies right grouped by category; nothing overlaps; node names readable, panning if it does not all fit | US1 |
| 2 | Compare with the **List** tab | Same applications and dependencies; a line for each attribution and no others | SC-001 |
| 3 | Read the legend and nodes | Each category named and coloured; dashed lines explained | US2 |
| 4 | Select an application, then **Show in list** | Its lines stand out; the list scrolls to it with focus | US3 |
| 5 | Using only the keyboard, repeat 4, then move a node, zoom, pan, fit, reset, re-arrange | Every action works; focus always visible | SC-006 |
| 6 | Move two nodes, scan again | Old graph stays with progress; afterwards the two nodes are where you left them | FR-028, FR-029 |
| 7 | Scan again and cancel | Graph stays, labelled as from the earlier scan | FR-028 |
| 8 | Hide the panel behind another tab and return; close it and reopen | Same graph, positions and selection | R7 |
| 9 | Open an empty folder and scan | "Not a supported repository" | FR-019 |
| 10 | Switch to a light, a dark and a high-contrast theme | Nodes, lines, text and legend readable in each | FR-011 |
| 11 | Search the graph, tooltips and the developer tools' DOM for `OUTBOUNDLENS_CANARY` | Not found | SC-008 |

Repeat 1 to 3 with the **attribution** fixture (`tests/fixtures/attribution`).

## Performance

```powershell
node scripts/measure-graph.ts
```

Prints appearance and response times at 200 nodes and at 1,000 dependencies. Targets (provisional): at 200 nodes, appear within 3 s and respond within 200 ms (SC-004); at 1,000 dependencies, respond within 1 s (SC-005). Record the output and the machine's specification in `evidence/performance.md`.
