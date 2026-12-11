# Quickstart: Validating Search, Filters and Graph Usability

How to see that the feature works. Contracts: [filter state](contracts/filter-state.md), [controls](contracts/filter-controls.md). Terms: [data model](data-model.md).

## Prerequisites

- `npm ci` and a build, as in `docs/development.md`.
- The reference fixtures of Features 5 and 6, which between them hold every category, unclassified dependencies, repeated names, and evidence paths that differ only in case or slash. Extend them if a row below cannot be tried.
- Real VS Code, started with the extension's development host.

## Automated

| Command | Proves |
|---|---|
| `npm run check` | formatting, lint, types, contracts are current |
| `npm test` | every unit, integration and end-to-end suite, including the new ones |
| `npx tsx scripts/measure-graph.ts` | filter timing at 200 and 1,000 nodes (SC-004, SC-005) |

## By hand, in real VS Code

Scan a fixture, then open the graph.

| # | Try | Expect |
|---|---|---|
| 1 | Turn on Database | Only databases are drawn. The line says "Showing n of N". Applications with none are gone, and it says how many (US1, FR-014) |
| 2 | Turn on Messaging too | Databases and messaging are drawn |
| 3 | Reset | Everything is back where it was, including a node you moved before (SC-010) |
| 4 | Search part of a name, then a host fragment, then a path fragment, in different letter case | The expected dependencies in each case (US2) |
| 5 | Search a password planted in the fixture | Nothing matches (FR-004, SC-009) |
| 6 | Combine Database with a search | Only those satisfying both |
| 7 | Search something that matches nothing | "No dependencies match." with a reset |
| 8 | Turn the unclassified option off, then on | They leave and return; the line counts them while hidden (US3) |
| 9 | Select a Database dependency, then turn on Messaging | It is deselected, the inspector closes, and the indication line says why (US4, FR-012) |
| 10 | Select one that stays shown and change another filter | It stays selected, and the inspector is unchanged (FR-011) |
| 11 | Filter to a few nodes, zoom and pan, change the filter again | The view does not move by itself; "Fit to view" frames only what is shown (FR-017) |
| 12 | With a filter on, switch to the list and back | The same filter and the same line; both views agree (FR-015) |
| 13 | Close the OutboundLens panel and reopen it | The filters and search are as they were (FR-016) |
| 14 | Use only the keyboard: Tab through every control, toggle each, type, reset | Each has a name, a visible focus mark, and works (US5, SC-006) |
| 15 | Turn on a screen reader or read the live region | The count is announced after typing stops, without moving focus (FR-019) |
| 16 | Switch to light, dark and both high-contrast themes | Controls are readable; measure contrast of text, borders and focus marks (SC-007) |
| 17 | Remove colour (greyscale) | Every category is still named in the filter, legend and nodes (SC-008) |
| 18 | Narrow the view to 320 px, then enlarge text to 200% | Controls wrap, nothing scrolls sideways or clips, and the graph is still at least 320 px high (FR-022) |
| 19 | Select an application, then turn on a category none of its dependencies has | It is hidden, deselected and the view says why (FR-011, FR-012, FR-014) |
| 20 | Hide the selected dependency by a filter, then run a new scan | It stays deselected, with the filters still applied to the new results (FR-012, FR-016) |
| 21 | Search the name of an application | Nothing is found for it as such; only dependencies whose name, address or path match (FR-003, FR-014) |
| 22 | With a category on, look at the unclassified option | It is shown, keeps its setting, and says it is not shown while a category is on (FR-002) |
| 23 | Reload the window | The filters are gone; closing and reopening the panel alone had kept them (FR-016) |

Record the results, the machine, and the contrast figures in `evidence/validation.md`, and the timing in `evidence/performance.md`.
