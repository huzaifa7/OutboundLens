# Research: Search, Filters and Graph Usability

**Date**: 2026-12-11. Decisions behind [plan.md](plan.md). Nothing in the Technical Context was left unresolved.

## R1 — Filtering is a pure function in the Webview over the results it holds

**Decision**: `filters.ts` takes the described graph, a search index and the filter state, and returns the ids of the dependencies and applications that are shown, with the counts. No new message asks the host to filter, and the analyzer is not involved.

**Rationale**: Everything searched is already in the Webview: the name, the masked address, and every evidence path. A pure function is testable without a browser, and the graph and the list both call it, so they cannot disagree (FR-015).

**Detail**: A dependency is shown when its category is allowed (no category turned on means all five; Other / Unclassified is shown only while no category is on and its own option is not off) and it matches the search (FR-001, FR-002, FR-003, FR-005). An application is shown when no filter is active, or when a shown dependency has a line to it (FR-014). Matching ignores case and spaces at either end, treats the text as a fragment and not a pattern, and treats `\` and `/` alike in paths.

**Alternatives considered**: Hiding nodes with CSS (they would still be focusable and spoken); filtering in the host (a round trip per keystroke for data the Webview holds).

## R2 — The whole graph is arranged; only the shown nodes are drawn

**Decision**: `GraphCanvas` still calls `arrange()` on the whole graph, so every node keeps its place and moved nodes keep theirs. Only the shown nodes and the lines between shown nodes are given to React Flow. Keyboard movement, the spoken descriptions and the legend use only what is shown. The existing rule that shows the view afresh when nodes come and go watches the whole graph's ids, not the shown ones.

**Rationale**: This gives "remaining nodes stay put" (the clarified FR-017) with no new layout code, and "Fit to view" frames only what is shown because React Flow fits the nodes it has. A reset shows the hidden nodes where they were because their places were never forgotten.

**Detail**: `neighbour()` is given the positions of the shown nodes only. Lines between a shown and a hidden node are not drawn.

**Alternatives considered**: Arranging only the shown nodes (closes up the layout, which was rejected in the clarification, and loses moved nodes' places); drawing hidden nodes invisible (focusable and in the accessibility tree).

## R3 — When a filter hides the selection, the selection is cleared

**Decision**: After any filter change, if the selected id is not in the shown set, `select(state, undefined)` runs. That closes the inspector (Feature 6 FR-002). A live region says "Selection cleared because of the filter." If focus was in the inspector it moves to the graph.

**Rationale**: It is the clarified rule (FR-012). It reuses the existing select/close path, so the inspector and the selection cannot disagree.

**Detail**: A new scan changing the results is not a filter change and keeps Feature 6's rules. A selection cleared by a filter is not restored by the reset (spec, User Story 4).

**Alternatives considered**: Keeping the node shown as an exception (rejected in the clarification).

## R4 — The search index is built once per set of results

**Decision**: `buildSearchIndex(results)` makes one lower-cased string per dependency from its name, its displayed (masked) address, and the paths of all its evidence, with both slash kinds turned into one. It is rebuilt only when the results change. Each keystroke scans the index.

**Rationale**: Hundreds of evidence paths per dependency are joined once, not on every keystroke (SC-004, SC-005). Building it only from displayed text is what makes FR-004 true by construction: a masked value is not in the index.

**Alternatives considered**: Searching the findings directly each time (repeats the work); fuzzy or word-wise matching (not asked for, and harder to state and test).

## R5 — Filters are remembered by the host with the rest of the view

**Decision**: The graph view message gets an optional `filters` object: the categories turned on, whether unclassified are excluded, and the search text (limited to 500 characters). The host's existing in-memory store keeps it, sends it back when a panel opens, and clears it when the workspace goes. The Webview saves the search text after a 300 ms pause and category changes at once.

**Rationale**: FR-016 says the filters survive closing and reopening the panel, and the panel does not retain its page when hidden, so the Webview cannot hold them. The store and the message already exist for exactly this. Saving the whole view on each keystroke could send up to 5,000 moved nodes each time, hence the pause.

**Detail**: One shared set serves both views (FR-015), so the filters live beside `view`, not inside the graph or list.

**Alternatives considered**: A new message just for filters (a second remembered thing to keep in step); keeping them in the Webview only (lost when the panel is closed, against FR-016).

## R6 — The search text is the developer's own, and is never logged

**Decision**: The host never logs a graph view payload (it logs only message types and rejection reasons). The search text is held in host memory only, so it is gone when VS Code closes. The schema limits it to 500 characters.

**Rationale**: Constitution III keeps secrets out of logs and persisted state. What the developer types is not read from the repository, but they could paste anything, so it is treated like the rest of the view: memory only, not logged.

**Detail**: Spec SC-009 is clarified: planted secrets in the repository cannot be found by search, and appear nowhere in the log or the stored filters, except text the developer themselves typed, which is held in memory and never logged.

**Reading of Principle III**: The principle keeps secrets read from the repository out of logs, Webview state and persisted state. The search text is not read from the repository, and it is held in memory only and not logged, so the principle is met. If a developer pastes a secret into the box, it stays in memory for the session, which is the same lifetime as the rest of the remembered view. ADR 0008 records this reading.

**Alternatives considered**: Keeping the search text out of the host (lost on close, against FR-016); hashing it (useless for restoring it).

## R7 — Announcements follow the same pause as the save

**Decision**: A polite live region says how many dependencies are shown out of how many, and says when the selection was cleared. It updates after the 300 ms pause for typing and at once for a category or the unclassified option.

**Rationale**: Announcing after every character is noise for a screen reader user (FR-019). The visible summary updates at once, as the graph does.

**Alternatives considered**: Announcing on every keystroke; announcing only on blur (too late to be useful).

## R8 — Contrast is stated as ratios and measured in real VS Code

**Decision**: "The agreed contrast checks" (SC-007, FR-020) are defined as: text at least 4.5:1, and control borders, focus indicators and the active-state mark at least 3:1, against what is behind them, in light, dark, high-contrast dark and high-contrast light. They are measured from computed styles in real VS Code, as Feature 6 checked colours, and recorded in `evidence/validation.md`. Controls use VS Code theme variables only, so a theme sets the colours.

**Rationale**: No contrast test exists in the repository, and the colours come from the user's theme at run time, so they cannot be computed in a unit test.

**Alternatives considered**: Hard-coded colours checked in a unit test (would ignore the user's theme and break high contrast).

## R9 — Category meaning is by text; no new symbols

**Decision**: Every place a category appears — the filter, the legend, each node — names it in text (FR-021). The filter's checkboxes are labelled with the category's name, and show the colour swatch only as a second cue. No new symbols are added.

**Rationale**: Text is the cue that works with colour removed, and nodes already carry it (Feature 5). Symbols would add design and testing for no extra reading.

**Alternatives considered**: A distinct icon per category (left open in the spec's assumptions; not needed to meet SC-008).

## R10 — Entries the analysis could not group

**Decision**: The list's "Not yet organised" entries have no category. While any category is turned on they are hidden. Otherwise they count as unclassified for the unclassified option, match the search by label, value and path, and are not counted in "x of y dependencies", which counts dependencies only.

**Rationale**: The spec speaks of dependencies; these are findings not yet grouped into one, shown only in the list. Treating them as unclassified follows what they are.

**Alternatives considered**: Never filtering them (they would stay while everything else changes, which would look like a bug); counting them (the graph could not show them, so the two views' totals would differ).
