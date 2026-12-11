# Quickstart: Validating the Dependency Inspector

## Automated

```powershell
npm run check
npm run build
npm test
npm run package
npm run package:verify
node scripts/measure-graph.ts      # includes the inspector timing (SC-004)
```

All must pass. SC-004: the inspector updates within 200 ms for a dependency with 100 evidence items in a graph of 200 nodes. SC-009: within 1 s for 500.

## In VS Code

Open a copy of the attribution fixture, run **OutboundLens: Scan Workspace**. Use the classification fixture for a dependency that is both configured and used in code.

Try row 3 first: it is the one thing automated tests cannot show.

| # | Do | Expect |
|---|---|---|
| 1 | Select a dependency | Inspector opens with its name, category, status, address and every piece of evidence grouped by application |
| 2 | Click a code reference | File opens beside OutboundLens at that line, cursor in the file; graph and inspector still visible |
| 3 | Focus an item, press Space | File shows the line; focus stays on the item; Tab goes to the next |
| 4 | Open three more items | All in the same column; no new columns |
| 5 | Open a configuration entry from the inspector, then from the list | Both land on its line; from the list it opens where it always has |
| 6 | Edit an opened file, then open its evidence again | Warning with **Scan again**; the recorded line is opened |
| 7 | Undo the edit and save, open again | No warning |
| 8 | Delete a file, open its evidence | "This file is no longer available" with **Scan again**; inspector unchanged |
| 9 | Drag the view narrower than 900 px and back | Inspector moves below and back; same dependency, same scroll |
| 10 | Pan, zoom, scroll the inspector, switch to another tab and back | All as left |
| 11 | Select a shared dependency, then an unattributed one | Labelled, with reasons; no application named as owner |
| 12 | Select an application | Inspector closes; the bar shows its dependency count |
| 13 | Keyboard only: reach a node, Enter, Tab into the inspector, Escape | Every step works; focus returns to the node |
| 14 | Light, dark and both high-contrast themes | Readable; nothing relies on colour |
| 15 | Search the inspector for `OUTBOUNDLENS_CANARY` | Not found |

Record results, including any not run, in `evidence/validation.md`.
