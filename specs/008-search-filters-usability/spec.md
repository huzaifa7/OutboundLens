# Feature Specification: Search, Filters and Graph Usability (Feature 7)

**Feature Branch**: `008-search-filters-usability`

**Created**: 2026-12-11

**Status**: Draft

**Input**: User description: "Feature 7 — Search, filters and graph usability" (OutboundLens Product Requirements, Notion: https://app.notion.com/p/Feature-7-Search-filters-and-graph-usability-4308326088c28155a152eadca243a3f7)

**Goal**: As a senior software engineer, I want to search and filter the dependency graph using accessible controls, so that I can focus on relevant dependencies as repository size increases.

**Depends on**: Feature 5 (the graph and list view) and Feature 6 (the inspector and its selection rules), both delivered, and through them Features 0 to 4.

## Clarifications

### Session 2026-12-11

- Q: When a filter change would hide the selected dependency, what happens? → A: It is deselected and its inspector closes; the view says why.
- Q: Are applications left with no shown dependency still shown? → A: No. They are hidden while a filter or search is active, and the indication says how many.
- Q: Do the search and filters apply to the list view too? → A: Yes, to both views, as one shared set.
- Q: When filters hide nodes, do the remaining nodes stay where they are or close up? → A: They stay exactly where they are, leaving gaps; "Fit to view" frames only the nodes that are shown.

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Narrow the graph to the categories I care about (Priority: P1)

A developer with a large repository turns on one or more categories, such as Database and Messaging, and the graph shows only dependencies of those categories. They can see at a glance which filters are on, how many dependencies remain out of how many there are, and clear everything with one action.

**Why this priority**: A graph with hundreds of dependencies is unreadable. Category filtering is the quickest way to shrink it, and it needs no typing.

**Independent Test**: Scan a fixture holding all six categories. Turn on one category, then two, and confirm only those dependencies are drawn; reset and confirm the full graph returns.

**Acceptance Scenarios**:

1. **Given** the graph holds dependencies of several categories, **When** the developer turns on one or more categories, **Then** only dependencies of those categories are shown.
2. **Given** no category is turned on, **When** the graph is shown, **Then** every category is shown, and the controls say so.
3. **Given** one or more filters are active, **When** the graph is shown, **Then** it states which filters are active and how many dependencies are shown out of how many there are.
4. **Given** one or more filters are active, **When** the developer resets them, **Then** the full graph is restored, with the same zoom and position it had.
5. **Given** the filters leave no dependency to show, **When** the graph is shown, **Then** it says that nothing matches and offers the reset, instead of showing a blank canvas.
6. **Given** filters hide some nodes, **When** the graph is shown, **Then** the nodes that remain are where they were, with gaps where the others were, and "Fit to view" frames only the nodes that are shown.
7. **Given** a category with no dependencies in the results, **When** the filters are shown, **Then** that category is either absent or shown as having none, and cannot be mistaken for a working filter.

---

### User Story 2 - Find a dependency by name, address or file (Priority: P1)

A developer types part of a name, a host or address fragment, or a source path, and the graph shows only the dependencies that match. They can combine this with category filters.

**Why this priority**: When the developer already knows what they are looking for, such as a host name from an incident or a file they are editing, typing is faster than browsing.

**Independent Test**: In a fixture with known hosts and file paths, search for a name, a host fragment and a path fragment in turn and confirm exactly the expected dependencies remain; combine with a category and confirm both apply.

**Acceptance Scenarios**:

1. **Given** the graph holds dependencies, **When** the developer searches by part of a dependency's name, **Then** every dependency whose name contains it is shown.
2. **Given** the same, **When** they search by a fragment of a host or address, **Then** every dependency whose displayed address contains it is shown.
3. **Given** the same, **When** they search by a fragment of a source path, **Then** every dependency with evidence in a matching file is shown.
4. **Given** a search and a category filter are both active, **When** the graph is shown, **Then** only dependencies that satisfy both are shown.
5. **Given** a search is active, **When** the developer clears it, **Then** the graph is as the category filters alone make it.
6. **Given** a search matches nothing, **When** the graph is shown, **Then** it says so and offers to clear the search.
7. **Given** text that looks like a secret or a credential in the repository, **When** the developer searches for it, **Then** it matches nothing, because search only sees what the product displays, which is masked.

---

### User Story 3 - Include or leave out unclassified dependencies (Priority: P2)

A developer who is tired of the grey Other / Unclassified nodes leaves them out with one control, and brings them back when they want to review what the analysis could not classify.

**Why this priority**: Unclassified dependencies are usually the noisiest and least useful on a first read, but hiding them for good would hide what may need review.

**Independent Test**: In a fixture with classified and unclassified dependencies, turn the unclassified option off and on and confirm they leave and return, with and without a category filter and a search.

**Acceptance Scenarios**:

1. **Given** the graph holds unclassified dependencies, **When** the developer turns the unclassified option off, **Then** they are not shown.
2. **Given** it is off, **When** the developer turns it on, **Then** they are shown again, unless a category is turned on or the search does not match them (FR-002).
3. **Given** the unclassified option is off, **When** the graph is shown, **Then** it counts as an active filter, and says how many unclassified dependencies it hides. While a category is on, the option is still shown and its setting kept, and it says that unclassified dependencies are not shown while a category is on.
4. **Given** the graph holds no unclassified dependencies, **When** the controls are shown, **Then** the option says there are none and cannot be mistaken for a working filter.

---

### User Story 4 - Keep my place when the filters change (Priority: P1)

A developer has a dependency selected and its inspector open, then changes a filter or the search. The selection and inspector never contradict what the graph shows.

**Why this priority**: The inspector is how a developer verifies a finding. A selection pointing at something that is no longer drawn, or an inspector open on a hidden node, would be confusing and untrustworthy.

**Independent Test**: Select a dependency of one category, filter to another category, and confirm it is deselected and the inspector closes with an explanation; then reset and confirm the graph and the inspector are consistent.

**Acceptance Scenarios**:

1. **Given** a selected dependency that the new filters still show, **When** the filters change, **Then** it stays selected, its inspector stays open and unchanged, and the graph does not move.
2. **Given** a selected dependency that the new filters would hide, **When** the filters change, **Then** it is deselected and its inspector closes, and the graph says that the selection was cleared because of the filter.
3. **Given** a selected application, **When** the filters change, **Then** it stays selected if some shown dependency still connects to it, and otherwise it is deselected as in the previous scenario.
4. **Given** the filters hide some nodes, **When** the developer moves between nodes by keyboard, **Then** hidden nodes are skipped and the selection is never on a hidden node.
5. **Given** the developer reset the filters, **When** the graph is shown again, **Then** every node that was shown before the filters is shown again where it was, including any the developer had moved. A selection cleared by a filter is not restored.

---

### User Story 5 - Use every control with a keyboard, a screen reader and any theme (Priority: P1)

A developer who uses a keyboard or assistive technology, or a light, dark or high-contrast theme, can operate the search and filters and tell the categories apart without relying on colour.

**Why this priority**: The product requires accessibility, and controls that cannot be reached or understood by everyone would fail the feature however well they filter.

**Independent Test**: With only a keyboard, operate every control and read each aloud through the accessible names; switch through light, dark and both high-contrast themes and check each; view the graph without colour and tell the categories apart.

**Acceptance Scenarios**:

1. **Given** a keyboard or assistive technology, **When** a control receives focus, **Then** it has an accessible name, a visible focus indicator, and its state (on or off, or the current text) can be read.
2. **Given** the same, **When** the developer activates a control, **Then** it works with the keyboard alone, and focus then stays on that control, or moves somewhere stated in this specification, and is never lost.
3. **Given** the filters change what is shown, **When** the graph updates, **Then** the new number shown out of the total is announced to screen readers without moving focus.
4. **Given** a light, dark, or high-contrast theme, **When** the view is shown, **Then** the controls, the active-filter indication and the graph remain usable, and the contrast ratios in SC-007 are met.
5. **Given** colour is unavailable or hard to tell apart, **When** categories are shown in the filters, the legend or on nodes, **Then** each is identified by its name as text, and the contrast ratios in SC-007 are met.
6. **Given** the narrowest supported view, **When** the controls are shown, **Then** they remain usable without sideways scrolling and without hiding the graph.

---

### Edge Cases

- A repository with no results to filter → the controls are absent; the existing empty-graph message is unchanged.
- Search text with leading or trailing spaces, or in different letter case → spaces at the ends are ignored, and case does not matter. Text of only spaces is no search, and is not active.
- Search text containing characters that mean something in markup or patterns → matched literally, and shown as plain text.
- Very long search text → up to 500 characters is accepted and matched as written, never breaking the layout; the box accepts no more.
- A path typed with either kind of slash → matches the same file, in every workspace folder alike.
- Several applications share a dependency → it is shown if it matches, and its lines to every application are kept.
- A dependency with evidence in several files → matches if any of them matches.
- A new scan finishes while filters are active → the filters stay as they were and are applied to the new results; a category that is no longer present is shown as having none. If the selected node is not shown under the filters, it is deselected and the view says why (FR-012), as it does if the scan took the node away (Feature 6).
- Filters hide most of a large graph → what remains stays spread out where it was; the developer can use "Fit to view" to frame it (FR-017).
- A scan is running, failed or was cancelled → the filters work on the results being shown, as the graph does.
- The view is hidden, or closed and reopened, while the window stays as it is → the filters and search are as they were. They are lost when the window is reloaded or VS Code is closed (FR-016).
- Filters are active and the developer switches between graph and list view → the same search and filters apply in both, and the list view says which are active.
- The developer moved some nodes, then filtered → moved nodes keep their positions when they are shown again.
- Applications that no shown dependency connects to → hidden, and the indication says how many (FR-014), even when the search text is an application's own name: search finds dependencies only. An application the developer has selected and that is then hidden is deselected as FR-012 says.
- Entries the list holds that the analysis has not grouped into a dependency have no category → FR-015 says how filters treat them.

## Requirements *(mandatory)*

### Functional Requirements

**Filters and search**

- **FR-001**: The graph view MUST offer a category filter that lets the developer turn on any number of the categories HTTP/API, Database, Messaging, Cache and Storage. With none turned on, every category is shown; with some turned on, only dependencies of those categories are shown.
- **FR-002**: The graph view MUST offer a separate option to include or exclude Other / Unclassified dependencies. It is on at first. It combines with the category filter as follows: an unclassified dependency is shown only when the option is on and no category is turned on (it is of none of them), and a classified dependency is shown only as the category filter allows. While a category is on, the option MUST stay shown and keep its setting, and MUST say that unclassified dependencies are not shown while a category is on.
- **FR-003**: The graph view MUST offer a text search. A dependency matches when the search text appears in its name, in the one address the inspector shows for it (masked; a dependency with none matches by name and path only), or in the path of any file that is evidence for it, in any application or none. The text is matched as a fragment, not as a pattern and not word by word. It ignores case and spaces at either end, and treats `\` and `/` as the same. Text of only spaces is no search. A path is the one shown relative to its workspace folder; the folder's name is not searched. The search finds dependencies only, so an application's name is not matched. The text is limited to 500 characters: the box accepts no more, and longer text pasted in is cut. Results update as the developer types, with no need to confirm.
- **FR-004**: Search MUST only match text the product displays somewhere in the graph, the inspector or the list: names, masked addresses and file paths. It MUST NOT match, and so MUST NOT reveal, anything that is masked, any value that was never displayed, or the contents of files.
- **FR-005**: The category filter, the unclassified option and the search MUST combine, so that a dependency is shown only if it satisfies all of those that are active:

  | Category on | Unclassified option | Search | A classified dependency is shown when | An unclassified dependency is shown when |
  | --- | --- | --- | --- | --- |
  | none | on | none | always | always |
  | none | off | none | always | never |
  | some | on or off | none | its category is on | never |
  | none | on | text | it matches | it matches |
  | none | off | text | it matches | never |
  | some | on or off | text | its category is on and it matches | never |
- **FR-006**: What is shown MUST be derived only from the results already held. Filtering and searching MUST NOT trigger a scan, read files, or change what the analysis found.

**Indication and reset**

- **FR-007**: Whenever any filter or search is active, the view MUST say so, and say which: the categories turned on, the unclassified option if off, and the search text. It MUST say how many dependencies are shown out of how many there are in the results, counting unclassified and unresolved ones, and, when the option is off and no category is on, how many unclassified dependencies the option hides. The search text is shown as typed, in full, as plain text; showing and announcing it is not storing it.
- **FR-008**: The view MUST offer one action that resets every filter and the search to their initial state, available only while something is active. After a reset the graph MUST be as it would be without any filtering (FR-017).
- **FR-009**: When nothing matches, the view MUST say that nothing matches and offer the reset, and MUST NOT show an empty canvas without explanation.
- **FR-010**: A category, or the unclassified option, with no dependencies in the results MUST be shown as having none, or be absent, so it cannot be mistaken for a control that does not work.

**Selection, inspector and view**

- **FR-011**: When the filters change, a selected node that is still shown MUST stay selected, and the inspector of a selected dependency MUST stay open and unchanged. A change that hides nothing MUST NOT change the selection. A change of filters MUST NOT move the graph (FR-017). An application is shown, for this purpose, when nothing is active or a shown dependency connects to it.
- **FR-012**: When the filters change and the selected node would no longer be shown, it MUST be deselected and the inspector, if open, MUST close, and the view MUST say, in visible text and not only to assistive technology, that the selection was cleared because of the filter, until the filters or the selection next change. The selection and the inspector MUST never describe something the graph does not show. If focus was in the inspector it MUST move to the graph; if it was in a filter control it MUST stay there. This applies equally when the filters have not changed but a new scan has, and the selected node is not shown under them.
- **FR-013**: Keyboard movement between nodes MUST skip nodes that are not shown. The list of nodes spoken to assistive technology MUST contain only nodes that are shown.
- **FR-014**: While any category filter, the unclassified option or the search is active, an application that no shown dependency connects to MUST be hidden, whatever the search text is, and the indication in FR-007 MUST say how many applications are hidden. With nothing active, every application is shown, including one with no dependencies.
- **FR-015**: The search and filters MUST apply to the graph and to the list view alike, as one shared set that is the same in both. The list view MUST meet FR-007 to FR-010 in the same words as the graph: the indication, the reset, the empty message when nothing matches, and the applications hidden. Entries the list holds that the analysis has not grouped into a dependency have no category: while a category is on they are hidden; otherwise they count as unclassified for the option, are matched by the search on their label, value and path, and are not counted in the numbers of FR-007.
- **FR-016**: Filters and search MUST be kept while the view is hidden, closed and reopened, switched between graph and list view, or given the results of a new scan, for as long as the window is not reloaded and VS Code stays open. They MUST be cleared when no folder is open, and kept when a different set of results arrives for the same workspace. They MUST NOT be stored beyond that, and the search text MUST NOT be written to logs or telemetry. What is remembered is only the categories turned on, the unclassified option and the text typed.
- **FR-017**: Showing and hiding nodes because of filters MUST NOT change the position of any node that stays shown, the developer's moved nodes, or their zoom and pan. The nodes that stay shown MUST NOT be re-arranged or closed up to fill gaps, and the view MUST NOT zoom or pan by itself. "Fit to view" MUST frame only the nodes that are shown. When a hidden node is shown again it MUST return to where it was, including a position the developer gave it.

**Accessibility and themes**

- **FR-018**: Every control MUST have an accessible name, expose its state, show visible focus, and be operable by keyboard alone. The tab order MUST be the search, the categories in the order of the legend, the unclassified option, the reset, then the graph as a single stop, as before. Focus MUST NOT be lost when a control is used or the graph changes: after the reset, focus stays on it, and it stays present while unavailable; when the reset in the empty message is used, focus moves to the search.
- **FR-019**: A change in what is shown MUST be announced to screen readers, stating how many dependencies are shown out of how many there are, without moving focus. A change to a category or the unclassified option is announced at once; while the developer is typing, the announcement is made once, within 1 second of their stopping, and not for each character. The indication and the empty message MUST be readable by assistive technology, and the empty message announced when it appears.
- **FR-020**: The controls, the indication, the empty message and the legend as this feature changes it MUST follow VS Code's light, dark and high-contrast themes, and MUST meet the contrast ratios in SC-007. The graph's nodes and lines keep the rules of Feature 5.
- **FR-021**: Everywhere a category is shown — the filter, the legend and each node — it MUST be named in text, so that its meaning never depends on colour. The categories MUST be distinguishable with colour removed.
- **FR-022**: The controls MUST stay usable at the narrowest supported view width, which is 320 pixels, as in Feature 6, without sideways scrolling, and MUST NOT take so much room that the graph is less than 320 pixels high. They MUST also stay usable, without clipping or overlap, with text enlarged to 200%.

**Scope**

- **FR-023**: This feature MUST NOT change what is discovered or the protocol between the analyzer and the extension, MUST NOT save filters or searches beyond FR-016, and MUST NOT include automatic re-scanning (Feature 8), exporting, or searching file contents.

### Key Entities

- **Filter state**: The categories turned on, whether unclassified dependencies are included, and the search text (at most 500 characters). Held only while the window is not reloaded and VS Code stays open. Holds no results and no secrets from the repository.
- **Shown set**: The dependencies that satisfy the filter state, and the applications FR-014 keeps. A view of the results, never a copy.
- **Match**: A dependency whose name, displayed address, or evidence file path contains the search text.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: On the reference fixtures, for every combination of category filter, unclassified option and search tried, the dependencies shown are exactly those that satisfy the rules, with none missing and none extra.
- **SC-002**: A developer can narrow the graph to one category in one action, and restore the full graph in one action.
- **SC-003**: After any change to the filters, the selection and the inspector are consistent with the graph in 100% of tries.
- **SC-004**: With a graph of 200 nodes, the graph updates within 200 milliseconds of a filter being changed or a search character being typed, on a development machine whose specification is recorded with the figure.
- **SC-005**: With a graph of 1,000 nodes, the same updates take under 1 second.
- **SC-006**: 100% of the controls can be operated by keyboard alone, and each has an accessible name and a readable state.
- **SC-007**: In light, dark and both high-contrast themes, text in every control, in the active-filter indication, in the empty message and in the legend has a contrast of at least 4.5:1, and the borders, focus indicators and marks of the controls at least 3:1, against what is behind them. Nodes and lines keep Feature 5's rules.
- **SC-008**: Every node, filter and legend entry names its category as text, for all six categories in all four themes; and in a greyscale view a reviewer can name the category of every one of them, without error.
- **SC-009**: None of the planted canary secrets in the repository can be found by search, and none appears in the log. What is remembered about the filters contains only the categories turned on, the unclassified option and the text the developer typed, which is held in memory only and never logged.
- **SC-010**: After a reset, the positions of 100% of nodes, including moved ones, are as they were before filtering.

## Constitution Check

| Principle | How this feature complies |
| --- | --- |
| I — Product integrity | Filters only hide and show what the graph already holds. They add no node or relationship types and no runtime claims. |
| II — Evidence-based analysis | Nothing is inferred. Search and filters read only what the analysis found. |
| III — Local-first privacy and security | Search sees only displayed, masked text. Filter state is not stored beyond the session and search text is not logged (FR-004, FR-016). The search text is the developer's own, not read from the repository; it is held in memory only and limited to 500 characters. |
| IV — Architectural discipline | The work is in the Webview, working from results it already holds. The analyzer and the protocol between it and the extension are unchanged (FR-023); the extension and Webview protocol gains one optional field. |
| V — Test-first engineering | Each story has an independent test, and the criteria are measurable. |
| VI — Quality and operational excellence | Keyboard, screen reader, theme, contrast and performance requirements are stated and measurable. |
| VII — Specification and change governance | This specification follows the same process as Features 0 to 6. |

## Assumptions

- The categories are the six the product already has. Other / Unclassified is controlled by its own option and is not one of the category choices.
- Within the category filter a dependency matches if its category is turned on; across the category filter, the unclassified option and the search, all active ones must be satisfied.
- Search is a single piece of text matched as a fragment, not a pattern. It is not split into words.
- Search does not look at application names, because Feature 7 is about dependencies. While anything is active, an application is shown only if a shown dependency connects to it (FR-014).
- A path match uses the path as displayed, relative to its workspace folder, with either kind of slash accepted.
- Filters start with nothing turned on, the unclassified option on, and no search.
- Category symbols beyond the text name are not required, and may be added if design finds them useful.
- Filters live in the Webview for the session, like the rest of the graph view, and are not saved across restarts.
- The reference fixtures are those used by Features 5 and 6, extended where needed to hold every category, unclassified dependencies, repeated names, and evidence paths that differ only in case or slash.
