# Data Model: Search, Filters and Graph Usability

**Date**: 2026-12-11. Nothing here is stored beyond the session, and nothing is sent to the analyzer. See [plan.md](plan.md).

## Filter state (`FilterState`)

What the developer has asked to see. Part of the remembered view, held by the host in memory ([contracts/filter-state.md](contracts/filter-state.md)).

| Field | Meaning | Rules |
|---|---|---|
| `categories` | The categories turned on | Any of HTTP/API, Database, Messaging, Cache, Storage, without repeats. Empty or absent means all five. Other / Unclassified is not one of them |
| `excludeUnclassified` | The unclassified option is off | Absent means false: unclassified dependencies are shown |
| `search` | The text searched for | At most 500 characters. Trimmed and compared without regard to case. Empty, only spaces or absent means no search |

**Active** means at least one category is on, or unclassified are excluded, or the search is not empty. The initial state is not active, and the reset returns to it.

## Search index

Built from the results, once per set of results, and never stored. One entry per dependency:

| Part | Where it comes from |
|---|---|
| Name | The name the graph shows on the node |
| Address | The one masked value the inspector shows as the address; none when it shows none; nothing masked or withheld |
| Paths | The path of every piece of evidence for the dependency, in any application or none, relative to its workspace folder (the folder's name is not included), with `\` and `/` treated alike |

The three parts are joined and lower-cased. A dependency matches when the trimmed, lower-cased search text appears in the entry.

## Shown set

The result of applying the filter state to the results. Derived, never copied.

| Field | Meaning |
|---|---|
| Shown dependencies | Those whose category is allowed, whose unclassified rule is met, and that match the search |
| Shown applications | All, when the state is not active; otherwise those with a line to a shown dependency |
| Counts | Dependencies shown and in total (every dependency in the results, unclassified and unresolved included); unclassified hidden by the option when no category is on; applications hidden |
| Selection | Kept only if the selected node is shown (FR-011, FR-012) |

## Rules

- **Category**: a classified dependency is shown when no category is on, or its category is on. An Other / Unclassified dependency is shown only when the unclassified option is not off and no category is on, because it is of no category that can be turned on. *(See R10 for entries not yet organised.)*
- **Combination**: all active parts must be satisfied (FR-005).
- **Places**: the place of every node is that of the whole graph. Filtering never changes a place (FR-017).
- **State change**: the selection is cleared when it falls outside the shown set (FR-012), whether the filters or the results changed; moved nodes, the zoom and the pan are never touched.
- **Lifetime**: held while the window is not reloaded and VS Code stays open; cleared when no folder is open; kept when new results arrive for the same workspace.
