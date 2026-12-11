# Data Model: Interactive Dependency Graph

**Spec**: [spec.md](spec.md) | **Research**: [research.md](research.md)

The graph adds no analysis data. Everything in GraphDescription is derived in the Webview from the scan results it already receives; the results are never changed (FR-023).

## GraphDescription (Webview only)

| Field | Type | Rules |
|---|---|---|
| applications | ApplicationNode[] | One per Application in the results |
| dependencies | DependencyNode[] | One per ExternalDependency that has at least one piece of evidence |
| lines | Line[] | At most one per (application, dependency) pair |
| categories | category[] | Those present, in the fixed order: http-api, database, messaging, cache, storage, other |

A description with no applications and no dependencies means there is no graph to draw.

## ApplicationNode

| Field | Type | Rules |
|---|---|---|
| id | string | The Application's id; stable across scans |
| name | string | Plain text |
| kinds | string | The kind of application, in words |
| detail | string, optional | Project path; present only when another application has the same name |

## DependencyNode

| Field | Type | Rules |
|---|---|---|
| id | string | The ExternalDependency's id |
| name | string | The same masked label the list view shows, from the dependency's first finding |
| category | category | From the results |
| product | product, optional | From the results |
| status | confirmed \| inferred \| unresolved | From the results |
| unowned | `shared` \| `unattributed`, optional | Present only when no attribution refers to the dependency. `shared` if any Unassigned record for it says shared, otherwise `unattributed` |
| reasons | Reason[] | Why no application has it; empty when `unowned` is absent |
| detail | string, optional | Present only when another dependency has the same name, category and product: where its first evidence is (path and line) |

## Line

| Field | Type | Rules |
|---|---|---|
| applicationId | string | An ApplicationNode |
| dependencyId | string | A DependencyNode |
| indirect | boolean | `false` if any attribution record for the pair has `via` `own` or `included` and no `matchedBySettingName`; otherwise `true` (FR-030) |

Attribution records naming an application or dependency that is not in the results produce no line.

## Arrangement

Output of `arrange(description, moved)`: a position `{ x, y }` for every node. Nodes in `moved` get exactly that position; all others are placed as in research R3. No automatically placed node overlaps any node. The same input always gives the same output.

## GraphViewState (held by the extension host, in memory)

| Field | Type | Rules |
|---|---|---|
| view | `graph` \| `list` | Which view is showing; starts at `graph` |
| selectedId | 32 hex, optional | A node id |
| moved | `{ id, x, y }[]` | At most 5,000; ids 32 hex; x and y finite, within ±1,000,000 |
| viewport | `{ x, y, zoom }`, optional | zoom between 0.02 and 4; absent means "show the opening view" (FR-035) |

Rules:

- When results are replaced by a completed or partial scan, entries in `moved` and `selectedId` that name no node are dropped (FR-017, FR-029). `viewport` is kept; if it is absent, the new graph is shown with the opening view.
- Re-arrange empties `moved` and removes `viewport`.
- Fit to view removes `viewport`. Reset view removes `viewport` and `selectedId`.
- `no_workspace` empties everything.

## Held results (extension host)

Changes to `ScanController` for FR-028:

| State | When a scan starts | While it runs | complete / partial | failed / cancelled |
|---|---|---|---|---|
| Held results have no application or dependency | Cleared (as today) | New batches are held and sent | Kept | Kept (as today) |
| Held results have at least one | Kept; `showingEarlierResults` set | New batches are collected aside, not sent | New results replace the held ones, sent as one `reset` message before the status | Collected results discarded; `showingEarlierResults` stays set |

`sourceFinding()`, `folderNames` and folder paths always belong to the held results, so "open source" matches what is on screen.

## Panel states (Webview)

Derived from the scan status and the description. "Graph" means the description has at least one node.

| Status | Graph? | The graph view shows |
|---|---|---|
| idle | no | Not scanned yet, with **Scan workspace** |
| no_workspace | no (cleared) | Open a folder to scan it |
| running | no | Scanning, with progress and **Cancel** |
| running | yes (earlier) | Graph, with progress and **Cancel** above it |
| complete | no, and `configFilesFound`, `sourceFilesFound`, `projectFilesFound` all 0 | Not a supported repository, and what is supported |
| complete | no, results exist that are not grouped | No graph can be drawn yet; **See the list** |
| complete | no, otherwise | Nothing found, saying what was looked for |
| complete | yes | Graph; a note if there are no applications or no dependencies |
| partial | either | As for complete without the unsupported row, plus "may be incomplete" and **See problems** |
| failed | either | The safe reason and **Try again**; the graph below if there is one, labelled as from the earlier scan when it is |
| cancelled | either | Cancelled and **Scan again**; likewise. **See the list** if results exist that could not be grouped |

## Contract additions (protocol 1.5)

| Where | Field | Type |
|---|---|---|
| ScanStatusPayload | showingEarlierResults | optional `true` |
| ScanSummary | projectFilesFound | optional integer ≥ 0; sent by every workspace scan |
| new message | `webview/saveGraphView` | GraphViewState |
| new message | `host/graphView` | GraphViewState |
