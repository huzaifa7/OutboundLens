# Feature Specification: Interactive Dependency Graph (Feature 5)

**Feature Branch**: `006-dependency-graph`

**Created**: 2026-12-11

**Status**: Delivered 2026-12-11 (main at `6b45838`; evidence in [`evidence/`](evidence/)). For SC-003 (task T048), the maintainer accepted a run by Claude in place of their own.

**Input**: User description: "Feature 5 — Interactive dependency graph" (OutboundLens Product Requirements, Notion: https://app.notion.com/p/Feature-5-Interactive-dependency-graph-4308326088c28199ba0ee5b1588c8363)

**Goal**: As a senior software engineer, I want OutboundLens to present application-to-dependency relationships in an interactive graph, so that I can understand a repository's external dependency landscape visually.

**Depends on**: Feature 0 and Feature 4 (both delivered), and through them Features 1 to 3.

## Clarifications

### Session 2026-12-11

- Q: Are dependencies that no application has shown on the graph? → A: Yes, as nodes with no lines, marked "Shared" or "Unattributed".
- Q: When a repository has hundreds of dependencies, what should the graph show when it first appears? → A: Everything, fitted to view; zoomed far out, boxes show only their category colour, and their text appears on zooming in. *Revised below after validation.*
- Q: (After trying the graph in VS Code, where fitting 29 nodes left every box without a name.) Should the graph still shrink to fit when it first appears? → A: No. It shrinks only as far as names stay readable; a graph too big for that starts at its top left and is panned, and fit to view still shows everything.
- Q: When the developer scans again while a graph is on screen, what is shown until the new scan finishes? → A: The old graph, with progress and cancel above it; it is replaced when the new scan finishes, and stays, labelled as from the earlier scan, if the new scan fails or is cancelled.
- Q: After the developer has moved nodes and scans again, where are the nodes on the new graph? → A: Moved nodes stay where they were put; everything else is arranged automatically around them without overlapping them.
- Q: How does the automatic arrangement place the nodes? → A: Applications on the left, dependencies on the right, with dependencies of the same category next to each other.
- Q: Does a line look different when the link is only indirect (through a library, or code reading a setting with a matching name)? → A: Yes. A line is dashed when all its evidence is indirect, and solid when any is direct; the legend and spoken descriptions say what this means.

## User Scenarios & Testing *(mandatory)*

### User Story 1 - See which applications depend on what, as a picture (Priority: P1)

A developer opens OutboundLens on a repository, scans it and sees a map: each deployable application and each external dependency is a box, and a line joins an application to every dependency that static evidence associates with it. A dependency used by several applications appears once, joined to each of them. The map arranges itself, with applications on the left and dependencies, grouped by category, on the right.

**Why this priority**: The product's primary experience is a dependency map, not a list. This is the smallest slice that delivers it.

**Independent Test**: Scan a fixture with several applications, a dependency used by two of them and an application with none. Confirm the map shows exactly those applications and dependencies, exactly the associations the results hold, nothing else, and no boxes overlapping.

**Acceptance Scenarios**:

1. **Given** the developer invokes the OutboundLens command, **When** the view opens, **Then** the dependency graph is what it shows.
2. **Given** a scan has found applications and dependencies, **When** the graph is shown, **Then** every node is either an application or an external dependency, and the two look different.
3. **Given** static evidence associates an application with a dependency, **When** the graph is shown, **Then** one line joins them, however many locations support it.
4. **Given** no evidence associates an application with a dependency, **When** the graph is shown, **Then** no line joins them.
5. **Given** two applications use the same dependency, **When** the graph is shown, **Then** it is one node joined to both.
6. **Given** a graph has just been shown, **When** the developer has done nothing else, **Then** applications are on the left and dependencies on the right, those of one category next to each other, no nodes overlap and node names can be read: the whole graph is in view if that leaves them readable, and otherwise it starts at its top left (FR-035).
7. **Given** any graph is shown, **When** the developer reads it, **Then** it says that a line is evidence found in the repository, not proof that a call happens.
8. **Given** a dependency that no application can be shown to have, **When** the graph is shown, **Then** it is a node with no lines, marked Shared or Unattributed.
9. **Given** an application's only evidence for a dependency is through a library or a matching setting name, **When** the graph is shown, **Then** their line is dashed; if the application's own files also hold evidence, it is solid.

---

### User Story 2 - Tell dependency kinds apart at a glance (Priority: P1)

A developer recognises databases, APIs, queues, caches and storage by their colour, can always read the category as text, and has a legend that explains the colours.

**Why this priority**: Without categories the map is a set of identical boxes.

**Independent Test**: Scan a fixture holding all six categories. Confirm each node has its category's colour and name, the legend lists exactly the categories present, and every category is still identifiable with colour removed.

**Acceptance Scenarios**:

1. **Given** a dependency node, **When** it is shown, **Then** it has the colour of its category, the category name in text, its name, and its product where known.
2. **Given** the graph shows dependencies, **When** the legend is visible, **Then** it explains every category on the graph.
3. **Given** colour cannot be seen, **When** the developer reads a node whose text is shown, or selects, hovers over or focuses any node, **Then** its category is still clear.
4. **Given** a dependency is inferred or unresolved, **When** it is shown, **Then** the node says so in text, and it does not look the same as a confirmed one.
5. **Given** a light, dark or high-contrast theme, **When** the graph is shown, **Then** nodes, lines, text and legend are readable.
6. **Given** the graph is zoomed too far out for node text to be read, **When** the developer zooms in, **Then** the text appears.

---

### User Story 3 - Move around and focus on one thing (Priority: P1)

A developer pans and zooms a large map, fits it back into view, selects a node to see what it is joined to, and rearranges or resets the view when it gets messy. All of this also works from the keyboard.

**Why this priority**: A map of a real repository does not fit on one screen and cannot be read without these.

**Independent Test**: On a graph larger than the view, pan, zoom, fit, select an application and a dependency, move a node, re-run the layout and reset the view, once with a mouse and once with the keyboard only.

**Acceptance Scenarios**:

1. **Given** the graph is shown, **When** the developer pans or zooms, **Then** the view follows.
2. **Given** the view has been moved or zoomed, **When** the developer chooses fit to view, **Then** every node is visible.
3. **Given** the graph is shown, **When** the developer selects a node, **Then** it is marked as selected and the nodes joined to it, with their lines, stand out from the rest.
4. **Given** a node is selected, **When** the developer clears the selection, **Then** the graph returns to its normal appearance.
5. **Given** nodes have been moved, **When** the developer re-runs the layout, **Then** the automatic arrangement returns.
6. **Given** the view has been moved or zoomed and a node is selected, **When** the developer resets the view, **Then** every node is visible and nothing is selected; moved nodes stay where they are.
7. **Given** a node is selected, **When** the developer asks to see its evidence, **Then** they are taken to it in the list view, where they can open the code.
8. **Given** only a keyboard, **When** the developer uses the graph, **Then** they can reach every node, select it and use every control.
9. **Given** the developer has moved some nodes, **When** a new scan replaces the graph, **Then** those that still exist are where the developer put them, and the others are arranged around them without covering them.

---

### User Story 4 - Understand why the graph is empty or incomplete (Priority: P2)

A developer who sees no graph, or only part of one, is told why and what to do next.

**Why this priority**: An unexplained blank map looks like a broken tool, but the graph is useful without this on a repository that scans cleanly.

**Independent Test**: Put the view into each state (not yet scanned, no folder open, scanning, nothing found, partial, failed, cancelled, unsupported repository) and confirm each says what happened and offers the right next step.

**Acceptance Scenarios**:

1. **Given** nothing has been scanned, **When** the view opens, **Then** it says so and offers to scan.
2. **Given** a scan is running, **When** the view is shown, **Then** it shows progress and offers to cancel, above the earlier graph if there is one.
3. **Given** a scan finds applications but no dependencies, **When** it ends, **Then** the graph shows the applications and says no dependencies were found; if it finds neither, the view says nothing was found and what was looked for.
4. **Given** a scan is partial, **When** the graph is shown, **Then** it says the graph may be incomplete and leads to the problems.
5. **Given** a scan fails, **When** the view updates, **Then** it says so, gives the reason it can safely give, and offers to try again; an earlier graph stays, labelled as from the earlier scan.
6. **Given** the open folder holds nothing OutboundLens can analyse, **When** it is scanned, **Then** the view says the repository is not supported and what is supported.
7. **Given** a scan is cancelled, **When** the view updates, **Then** it says so and offers to scan again; an earlier graph stays, labelled as from the earlier scan, and without one the view shows what the cancelled scan can show.
8. **Given** no folder is open, **When** a scan is asked for, **Then** the view says to open a folder.

---

### Edge Cases

- An application with no dependencies → shown as a node with no lines.
- A dependency that no application has → shown as a node with no lines, marked **Shared** or **Unattributed** (FR-005).
- A repository with dependencies but no applications → every dependency is a node with no lines; the view says no applications were found.
- Two applications with the same name → two nodes, told apart by their project path.
- Two dependencies with the same name but different categories → two nodes, told apart by category.
- Two dependencies with the same name and category → two nodes, each also showing its product or, if that does not tell them apart, where its first evidence is (FR-008).
- A very long name or address → shortened on the node, available in full when the node is selected, hovered or focused; never breaks the layout.
- A name containing markup or script → shown as plain text.
- A dependency joined to most applications → each line is still shown.
- Hundreds of dependencies → all are nodes; none is collapsed or left out (FR-027). The graph opens at its top left with names readable, and fit to view shows them all.
- Many unresolved dependencies → all shown, each marked unresolved.
- A new scan while a node is selected → the node stays selected on the earlier graph while the scan runs, and on the new one if it still exists; otherwise nothing is selected.
- The view is hidden, or closed and reopened, while VS Code stays open → the latest results are shown again, as the developer left them (FR-034).
- The view is narrow (down to 320 pixels wide) → the graph, its controls and the legend remain usable; the legend can be hidden.
- A scan stops before dependencies are grouped → the view explains that no graph can be drawn yet and leads to the list of results.
- A partial scan finds nothing → the view says nothing was found and that the results may be incomplete; it never calls the repository unsupported.
- A new partial scan finds much less than the earlier one → it still replaces the earlier graph, and says it may be incomplete.
- The open folders change while a graph is shown → the graph stays until the next scan; a scan with no folder open clears it.

## Requirements *(mandatory)*

### Functional Requirements

**Opening and contents**

- **FR-001**: Invoking the OutboundLens command MUST open a view whose primary content is the dependency graph. The existing scan action MUST fill it, with no further setup.
- **FR-002**: The graph MUST have exactly two kinds of node: deployable applications and external dependencies. Classes, methods, source locations, projects that are not applications, and packages MUST NOT appear as nodes or lines.
- **FR-003**: A line MUST join an application to a dependency only where the scan's results attribute that dependency to that application. There MUST be at most one line per pair, and no line between two applications or two dependencies.
- **FR-030**: A line MUST be dashed when all the evidence for it is indirect, and solid when any is direct. A piece of evidence is indirect if it reaches the application through a library, or is there only because code reads a setting with a matching name. All other evidence is direct, including evidence in files the application's project includes from elsewhere.
- **FR-004**: Every application found MUST be a node, including one with no dependencies. Every dependency found MUST be a node, appearing once.
- **FR-005**: A dependency that no application has MUST be a node with no lines, marked in text **Shared** or **Unattributed** as the results have it, with the reasons available when it is selected. If the results call some of its evidence shared and some unattributed, it is marked **Shared**. A dependency that an application does have MUST NOT be so marked, even if some of its evidence belongs to no application; that evidence stays in the list view.
- **FR-006**: The view MUST say that a line shows evidence found in the repository and does not show that the application calls the dependency.
- **FR-007**: The existing list view, with all evidence and the ability to open source locations, MUST remain reachable from the graph, and the developer MUST be able to switch between them. The graph is shown first.

**Appearance**

- **FR-008**: Except as FR-027 allows, an application node MUST show its name and kind of application. A dependency node MUST show its name, category, product where known, status when it is not confirmed, and Shared or Unattributed where FR-005 applies. A dependency's name is the label the list view shows for it, including when it is unresolved. Two nodes that would otherwise read the same MUST each show something that tells them apart: for applications the project path, for dependencies the product or else where the first evidence is.
- **FR-009**: Each category MUST use the colour fixed by Feature 4, with the category name in text wherever a node's text is shown (FR-027).
- **FR-010**: A legend MUST explain every category present on the graph and how applications, dependencies, non-confirmed status, shared and unattributed dependencies, and solid and dashed lines are drawn. It MUST be shown at first, and the developer MUST be able to hide and show it.
- **FR-011**: The graph MUST be readable in light, dark and high-contrast themes, following the editor's theme as it changes.
- **FR-027**: Every node MUST be on the graph whatever its size; nodes are never collapsed together. When zoomed out so far that node text would be less than half its normal size, a node MAY be drawn without text, a dependency showing only its category colour; status and Shared or Unattributed need not be visible on it then. Applications and dependencies MUST still look different. A node that is selected, hovered or focused MUST show, at a readable size, its full name, its category or kind of application, its status when not confirmed, and Shared or Unattributed. Zooming in MUST bring the text back.
- **FR-035**: When the developer has not panned or zoomed, the graph MUST be shown at a zoom at which node text is drawn: whole and centred if it fits at that zoom, and otherwise starting at its top left, where the applications are. This also applies when the view is shown again after being hidden or closed without having been panned or zoomed. Fit to view, reset view and re-arrange still show every node.
- **FR-036**: When an application is selected, what is shown about it MUST include how many dependencies its lines reach, including when that is none, so the number is known even when some of them are out of view.
- **FR-037**: When a scan finishes, completely or partly, and its graph is the selected view, the panel MUST scroll so that the graph starts at the top of the panel, or as near to it as the panel can scroll. It MUST NOT scroll for anything else, such as selecting a node or switching views.
- **FR-031**: No distinction may rest on colour alone: applications and dependencies differ in shape; category and status are given in text (subject to FR-027); direct and indirect lines differ in being solid or dashed; and the selected node and what it is joined to differ from the rest in outline or line weight as well as strength. A dashed style MUST be used only for indirect lines.

**Interaction and layout**

- **FR-012**: The developer MUST be able to pan, zoom, **fit to view** (every node visible; selection unchanged) and **reset the view** (fit to view and clear the selection). Neither moves any node.
- **FR-013**: The developer MUST be able to select one node, which marks it and emphasises its lines and the nodes they reach, and to clear the selection. Lines cannot be selected.
- **FR-032**: While a node is selected, the view MUST show its full name, its category or kind of application, its status and, for a shared or unattributed dependency, the reasons, with actions to show it in the list and to clear the selection. It MUST NOT show evidence (Feature 6).
- **FR-014**: From a selected node the developer MUST be able to go to its entry in the list view, which receives keyboard focus. A dependency listed more than once leads to its first entry.
- **FR-015**: The graph MUST be arranged automatically with no overlapping nodes, and the same results with no moved nodes MUST give the same arrangement. Applications MUST be placed to the left of all dependencies, and dependencies of the same category next to each other, including those with no lines. Nodes the developer has moved are exempt from this placement (FR-016, FR-029).
- **FR-016**: The developer MUST be able to move nodes anywhere, even over other nodes, and to re-run the automatic arrangement, which also fits the graph to view.
- **FR-017**: When results are replaced by a new scan, the selection MUST be kept if the node still exists. If the developer has panned or zoomed since the view was last fitted, the zoom and position MUST be kept; otherwise the new graph is shown as it first opens (FR-035).
- **FR-029**: When results are replaced by a new scan, a node the developer moved MUST stay where they put it if it still exists. All other nodes MUST be arranged automatically without overlapping each other or the moved ones. Re-running the arrangement MUST forget all moved positions.
- **FR-034**: Moved nodes, the selection, zoom, position and which view is showing (graph or list) MUST survive the view being hidden, or closed and reopened, while VS Code stays open. None of them is kept after VS Code closes.

**States**

- **FR-018**: The view MUST have a distinct, plainly worded state for: not yet scanned; no folder open; scanning; nothing found; partial results; failed; cancelled; and unsupported repository. Each MUST offer the next step where there is one (scan, cancel, try again, see problems). When a scan has finished, the view shows the first of these that applies: the graph, if there is at least one node (saying so if there are no applications or no dependencies); unsupported repository; that results were found but could not be grouped into a graph, leading to the list; nothing found. A partial scan additionally says the results may be incomplete.
- **FR-028**: While a new scan runs, an earlier graph MUST stay on screen and usable, with progress and cancel shown with it, and the list view MUST keep showing the same earlier results. A new scan that finishes, fully or partially, MUST replace both, even if it found less. If the new scan fails or is cancelled, the earlier results MUST stay, plainly labelled as from the earlier scan together with what happened, until a later scan finishes; what the failed or cancelled scan had found is discarded. When there is no earlier graph, a scan shows its results as before this feature, including what a cancelled scan had found.
- **FR-019**: An unsupported repository is one in which a scan that completes fully finds no C# project, C# source file or supported configuration file.
- **FR-020**: Showing the graph MUST NOT lose the problems, projects needing review, or shared and unattributed results that the panel shows today.

**Accessibility, safety and separation**

- **FR-021**: Everything the developer can do with the graph MUST be possible by keyboard, with visible focus: move between nodes, select, clear the selection, show a node in the list, pan, zoom, fit, reset, move a node, re-run the arrangement, hide and show the legend, switch between graph and list, and use the actions of any view state. The graph MUST be a single stop in the tab order, with arrow keys moving between its nodes, so that it can be passed in one keystroke however many nodes it has. Focus MUST NOT be lost: when the graph is replaced it stays on the same node if that still exists and otherwise on the graph.
- **FR-033**: Each node MUST have a spoken description giving its name, whether it is an application or a dependency, its category and status, whether it is shared or unattributed, and what it is joined to, saying which of those links are indirect. Where nodes show a project path or a file and line to be told apart, the description MUST say it too. It MAY name only the first ten connections if it says how many more there are; all are in the list view.
- **FR-022**: All text from the repository MUST be shown as plain text, only in its already-masked form, wherever it appears: nodes, labels, the selection details, state messages and spoken descriptions. Nothing about the graph is loaded from or sent to a remote service. A fixed link that the developer chooses to follow, such as a credit for a library, is allowed if it carries nothing about the repository.
- **FR-023**: What the graph shows MUST be derived from the scan's results through a description that holds only nodes, lines and their display details, independent of how the analysis was done. The graph MUST NOT change the results.

**Documentation and tests**

- **FR-024**: How to read and use the graph, its keyboard controls and its limitations MUST be documented for users.
- **FR-025**: Automated tests MUST cover which nodes and lines are produced, every state, selection, the controls, keyboard operation and safe rendering.

**Out of scope**

- **FR-026**: This feature MUST NOT include the dependency inspector (Feature 6), search or filters (Feature 7), saving results or arrangements, automatic re-scanning (Feature 8), or exporting the graph.

### Key Entities

- **Graph description**: What is to be drawn for one set of results: the nodes, the lines and the categories present.
- **Application node**: One deployable application; has a stable identifier, a name and a kind.
- **Dependency node**: One external dependency; has a stable identifier, a name, a category, an optional product, a status and, if no application has it, whether it is shared or unattributed.
- **Line**: Evidence-backed attribution of one dependency to one application; either direct or indirect (FR-030).
- **View state**: Which node is selected, how far the view is zoomed and panned, where nodes have been moved and which view is showing; kept only while VS Code is open.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: On the reference fixtures, the graph has 100% of the applications and dependencies, exactly the lines the results hold, and no other nodes or lines.
- **SC-002**: On the reference fixtures, no automatically arranged node overlaps any other node.
- **SC-003**: On a generated graph the person has not seen, with 3 applications and 30 dependencies, selecting an application once makes all its dependencies stand out, and they can name them all within 10 seconds of the graph appearing (checked by hand by the maintainer).
- **SC-004**: With 200 nodes and up to 300 lines, the graph is fully drawn within 3 seconds of the results arriving, and selecting, panning and zooming respond within 200 milliseconds, measured on a development machine whose specification is recorded with the figures.
- **SC-005**: With 1,000 dependencies, all are drawn, and selecting, panning and zooming each take effect within 1 second; the appearance and response times are recorded as the baseline for Feature 9.
- **SC-006**: 100% of the actions listed in FR-021 can be completed with a keyboard alone.
- **SC-007**: In each of the eight view states of FR-018, a developer can tell what happened and what to do next without reading a log.
- **SC-008**: None of the planted canary secrets appears anywhere in the graph, its spoken descriptions or its stored view state.

## Constitution Check

| Principle | How this feature complies |
|---|---|
| I — Product integrity | Two node kinds; lines only for attribution; nothing internal to the code (FR-002, FR-003). |
| II — Evidence-based analysis | Lines come from evidence, status and indirect links are shown, and the view says it is not runtime proof (FR-003, FR-006, FR-008, FR-030). |
| III — Local-first privacy and security | Masked text only, shown as plain text, nothing remote (FR-022). |
| IV — Architectural discipline | The graph is derived from the results and does not analyse anything (FR-023). |
| V — Test-first engineering | Required test coverage is stated (FR-025). |
| VI — Quality and operational excellence | Keyboard use, themes, text beside colour, clear states and measured performance (FR-009, FR-011, FR-018, FR-021, FR-031, FR-033, SC-004). |
| VII — Specification and change governance | Scope is bounded to Feature 5 (FR-026). |

No constitutional exceptions are requested.

## Assumptions

- "The OutboundLens command" means the existing ones: **OutboundLens: Open** shows the graph view, and **OutboundLens: Scan Workspace** shows it and scans. Opening does not scan by itself.
- The list view stays because the product requirements allow lists to support the graph but not replace it, and because evidence has nowhere else to be shown until the inspector (Feature 6).
- Selecting a node does not open a detail panel; that is Feature 6.
- The category colours and names are the ones delivered by Feature 4.
- A first scan, with no earlier graph, shows results as it does today.
- The product requirements leave final performance thresholds to Feature 9, after a baseline. The figures in SC-004 and SC-005 are provisional targets for this feature.
- The reference fixtures are the attribution and classification fixtures already in the repository, extended where needed so that between them they hold all six categories, a shared dependency, an unattributed one and a line that is indirect through a library; plus generated large ones for performance. A line cannot be indirect through a setting name alone with today's analysis, because code is only matched to a setting that the application also has in its configuration, so that part of FR-030 is tested with constructed results.
