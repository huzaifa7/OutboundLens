# ADR 0008: Search and filters

- **Status:** Accepted
- **Date:** 2026-12-11
- **Feature:** F7, Search, filters and graph usability ([plan](../../specs/008-search-filters-usability/plan.md))

## Context

Feature 7 lets a developer narrow a large graph or list by category, by an unclassified option and by text, without losing their place ([research](../../specs/008-search-filters-usability/research.md)).

## Decision

**Filtering is done in the Webview**, as a pure function of the results it already holds and the filter state. The analyzer and its scan protocol are unchanged, and nothing is re-scanned.

**The whole graph is arranged, and only the shown nodes and lines are drawn.** Positions come from the same arrangement as before, so a node that stays shown does not move when others are hidden, and a node that comes back returns to where it was, including a place the developer gave it. "Fit to view" is given only the shown nodes. The "shown afresh as nodes come and go" rule watches the whole graph, so a filter never re-opens the view.

**One shared state serves the graph and the list.** The list applies the same shown set. Entries the analysis has not grouped into a dependency have no category and follow the unclassified option.

**A selection a filter hides is cleared**, with the reason in visible text and in the live region, rather than left pointing at something that is not drawn.

**The search index is built once per set of results** from what the list is built from: the name, the one address the inspector shows, and every evidence path. Only what a person can see is searchable, so a value the analyzer withheld cannot be found.

**The host keeps the filters in memory with the rest of the remembered view** and returns them when a panel opens. **Protocol 1.7** adds an optional `filters` object to the saved graph view (`categories`, `excludeUnclassified`, `search`), with `additionalProperties: false` and the search limited to 500 characters. The major version stays 1.

**The search text is saved 300 ms after typing stops**; category and option changes are saved at once. The announcement follows the same pause.

### Reading of Constitution III for the typed search text

Principle III keeps secrets read from the repository out of logs, telemetry, Webview state and persisted state. The search text is not read from the repository. It is the developer's own, held in host memory only for the life of the window, never written to disk and never logged: the host logs only message types and reasons, never payloads. A developer who pastes a secret into the box holds it in memory for the session, which is the lifetime of the rest of the remembered view. Planted secrets in the repository cannot be found by search and appear nowhere in the log or the stored filters.

## Consequences

- No new dependency and no change to the content security policy.
- A filter change redraws only the shown nodes; on 1,020 nodes it took about 50 ms ([figures](../../specs/008-search-filters-usability/evidence/performance.md)).
- Filters are lost when the window is reloaded, by design (FR-016).
