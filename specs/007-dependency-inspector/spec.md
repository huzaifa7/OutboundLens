# Feature Specification: Dependency Inspector and Source Navigation (Feature 6)

**Feature Branch**: `007-dependency-inspector`

**Created**: 2026-12-11

**Status**: Draft

**Input**: User description: "Feature 6 — Dependency inspector and source navigation" (OutboundLens Product Requirements, Notion: https://app.notion.com/p/Feature-6-Dependency-inspector-and-source-navigation-4308326088c281d5b03ad4e9dcc6b530)

**Goal**: As a senior software engineer, I want to inspect a dependency's details and navigate directly to its source evidence, so that I can verify findings and understand where each dependency is declared.

**Depends on**: Feature 5 (delivered), and through it Features 0 to 4.

**Replaces**: For a selected **dependency**, the inspector replaces the selection details of Feature 5's FR-032, including its rule that no evidence is shown. A selected application keeps Feature 5's FR-032 and FR-036.

## Clarifications

### Session 2026-12-11

- Q: Where does a file opened from the inspector appear? → A: Beside OutboundLens, so the graph and the inspector stay visible.
- Q: Where does the inspector sit in the OutboundLens view? → A: To the right of the graph when the view is wide enough, below it when it is not.
- Q: After opening a piece of evidence, does the cursor move into the file or stay in the inspector? → A: A click or Enter moves into the file; Space shows the file and stays in the inspector.
- Q: Is the developer warned when a file has been edited since the scan, so the line may be wrong? → A: Yes. The recorded line is opened, and the developer is told the file has changed since the scan and offered a new scan. No attempt is made to find where the line moved to.
- Q: Does the list view also get opening of configuration entries and the changed-file warning? → A: Yes, both. Files opened from the list still open where they do today.

## User Scenarios & Testing *(mandatory)*

### User Story 1 - See everything known about a dependency (Priority: P1)

A developer selects a dependency on the graph and an inspector opens next to it, saying what the dependency is and listing every place in the repository that shows it exists: configuration entries with their key paths, and code references with the class and method they are in. Selecting another dependency changes the inspector to that one.

**Why this priority**: The graph says that a dependency exists; the inspector is how a developer checks that it is true. It is useful even before anything can be opened from it, because it gives file and line.

**Independent Test**: Scan a fixture with a dependency declared in configuration and used in several places in code. Select it and confirm the inspector shows its category and name, and every one of those places with its file, line and either key path or class and method.

**Acceptance Scenarios**:

1. **Given** the graph is shown, **When** the developer selects a dependency node, **Then** an inspector opens within the OutboundLens view showing its name, category, product where known, status and address as masked.
2. **Given** a dependency with several declarations and code references, **When** the inspector shows it, **Then** every one the results hold is listed, and their number is stated.
3. **Given** evidence from configuration, **When** it is listed, **Then** it shows the file, the line and column where known, and the configuration key path.
4. **Given** evidence from code where the containing class and method are known, **When** it is listed, **Then** it shows the file, line, column, class and method.
5. **Given** evidence from code where the class or method is not known, **When** it is listed, **Then** the inspector says it is not known and shows nothing guessed in its place.
6. **Given** the inspector is open, **When** the developer selects a different dependency, **Then** it shows the newly selected one and nothing of the previous one.
7. **Given** the inspector is open, **When** the developer clears the selection or selects an application, **Then** the inspector closes.

---

### User Story 2 - Open the code or configuration (Priority: P1)

From any piece of evidence the developer opens the file at that exact place in VS Code, beside the graph and inspector, reads it, and carries on to the next piece.

**Why this priority**: Verifying a finding means looking at the line. Without this the developer has to find the file by hand.

**Independent Test**: With a dependency selected on a panned and zoomed graph, open a configuration entry and a code reference, confirm each puts the cursor on the right line, return, and confirm the same selection, view and inspector.

**Acceptance Scenarios**:

1. **Given** a code reference in the inspector, **When** the developer opens it, **Then** the file opens beside OutboundLens with the cursor at that line and column, and the graph and inspector stay visible.
2. **Given** a configuration entry in the inspector, **When** the developer opens it, **Then** the file opens at its line, or at the top if no line is known.
3. **Given** a code reference whose value is declared somewhere else, **When** the inspector lists it, **Then** the use and the declaration can each be opened.
4. **Given** the developer has opened a file from the inspector, **When** they return to OutboundLens, **Then** the selected dependency, the zoom and position of the graph, any moved nodes and the inspector are as they were.
5. **Given** the file has been deleted or moved since the scan, **When** the developer tries to open it, **Then** they are told it could not be opened, and the inspector stays as it was.
6. **Given** focus is on an evidence item, **When** the developer clicks it or presses Enter, **Then** the file opens and the cursor is in it.
7. **Given** focus is on an evidence item, **When** the developer presses Space, **Then** the file shows that line and focus stays on the item, ready to move to the next.
8. **Given** a file has been edited since the scan, **When** the developer opens evidence in it, **Then** it opens at the line the scan recorded, and they are told the file has changed, so the line may no longer be right, and are offered a new scan.
9. **Given** the list view, **When** the developer opens a configuration entry or a code reference, **Then** it opens at its line, where the list opens files today, with the same warning if the file has changed.

---

### User Story 3 - Know which applications it belongs to, and how sure that is (Priority: P1)

The inspector names each application the dependency is attributed to, says how that link was established, and says plainly when no application, or no single application, can be shown to have it.

**Why this priority**: "Which applications depend on this?" is the question the product exists to answer, and a link through a shared library deserves less trust than one in the application's own files.

**Independent Test**: Select, in turn, a dependency used by two applications (one directly, one through a library), one that is shared and one that is unattributed, and confirm what the inspector says about ownership for each.

**Acceptance Scenarios**:

1. **Given** a dependency used by several applications, **When** the inspector shows it, **Then** every one of them is named, each with its own evidence.
2. **Given** an application's link is only through a library, or only through a matching setting name, **When** the inspector shows it, **Then** it says so, naming the library or the setting.
3. **Given** a dependency that no application can be shown to have, **When** the inspector shows it, **Then** it is labelled Shared or Unattributed with the reasons, and no application is presented as owning it.
4. **Given** a dependency that has applications but also evidence that belongs to none, **When** the inspector shows it, **Then** that evidence is listed separately, labelled with why it belongs to no application.
5. **Given** a dependency or a piece of evidence that is inferred or unresolved, **When** it is shown, **Then** it is labelled as such and not presented as confirmed.

---

### Edge Cases

- A dependency with hundreds of occurrences → all are listed; the inspector scrolls on its own and the graph stays usable (SC-009).
- The scan had to leave some evidence out because of its limits → the inspector says the list may be incomplete.
- The same evidence supports more than one application → it is listed under each.
- The file is shorter than it was at the scan → it opens at its last line, with the warning that it has changed (FR-029).
- The file has unsaved edits → it counts as changed.
- The file was edited while the scan was running → it counts as changed.
- Several pieces of evidence in one changed file are shown in a row → there is never more than one warning for that file on screen.
- The path of a piece of evidence now leads, through a link, outside the workspace → it is not opened.
- The place beside OutboundLens that was used before has been closed, or OutboundLens has been moved into it → the file opens in another place beside OutboundLens, never over it.
- An unresolved dependency with no address → the inspector says what the code or configuration refers to, such as the name of an environment variable, and never its value.
- Code outside any class, such as top-level statements → listed with no class, and with a method only if it is in a named local function; it says what is not known.
- Several workspace folders → each location says which folder it is in.
- Another editor is already open beside OutboundLens → the file opens there, and OutboundLens is not covered.
- A new scan finishes while the inspector is open → it shows the new results for the same dependency; if that dependency has gone, it closes.
- A scan is running, failed or was cancelled → the inspector shows the earlier results, as the graph does, and they can still be opened.
- The view is hidden, or closed and reopened, while VS Code stays open → the inspector is open on the same dependency.
- The view is narrow (down to 320 pixels wide) → the inspector is below the graph; the graph keeps a height of at least 320 pixels, the inspector at least 200, and nothing needs scrolling sideways.
- The view's width changes while the inspector is open, such as when a file opens beside it → the inspector moves between right and below, keeping the selection and what was being read (FR-027).
- Very long names, paths or key paths → wrapped in full in the inspector, never shortened; they never break the layout.
- Names containing markup or script → shown as plain text.

## Requirements *(mandatory)*

### Functional Requirements

**The inspector**

- **FR-001**: Selecting a dependency node MUST open an inspector within the OutboundLens view, or update it if it is open. No separate application or window is opened.
- **FR-002**: The inspector MUST always describe the selected dependency. Clearing the selection or selecting an application MUST close it, and closing it MUST clear the selection. An application node keeps the short description it has today.
- **FR-003**: Opening, updating or closing the inspector MUST NOT change the zoom or position of the graph, except that the graph MAY move as little as needed to keep the selected node in view. Opening or updating it MUST NOT change the selection; closing it clears the selection (FR-002). The graph changing size because of the inspector does not show it afresh (Feature 5 FR-035), and that small movement does not count as the developer panning (Feature 5 FR-017).
- **FR-004**: The inspector MUST show the dependency's name, category, product where known, status, and address as masked, or for an unresolved dependency what it refers to: the kind of thing (such as an environment variable, a configuration key or a value set elsewhere in the code) and its name where the scan has one, never its value.
- **FR-005**: The inspector MUST keep the ability to show the dependency in the list view. Returning to the graph MUST show the inspector again on the same dependency, scrolled as it was.
- **FR-027**: The inspector MUST be to the right of the graph when the OutboundLens view (not the VS Code window) is at least 900 pixels wide, and below the graph when it is narrower. It MUST follow the width as it changes, without losing the selection, the graph's zoom and position, or how far the inspector was scrolled. How much room each takes is left to design, within the limits in Edge Cases.

**Evidence**

- **FR-006**: The inspector MUST list every declaration and occurrence the results hold for the dependency, and say how many there are, counting each once even if it is listed under more than one application. If the scan stopped collecting findings because it reached its limit, or skipped a file as too large, the inspector MUST say the list may be incomplete.
- **FR-007**: Each item MUST say whether it comes from configuration or from code, and give the file path and, where known, line and column. With more than one workspace folder it MUST name the folder.
- **FR-008**: A configuration item MUST show its configuration key path, its masked value where that differs from the dependency's address, any environment, and anything it refers to.
- **FR-009**: A code item MUST show the containing class and method where the scan established them, and say plainly what is not known where it did not: the class and method, only the class, or only the method. It MUST show the scan's fixed name for the kind of code written there, which describes the code and not anything it does when run, and where its value is declared if that is elsewhere.
- **FR-010**: Class and method describe only where the reference is written. The inspector MUST NOT show or suggest callers, call chains, execution paths, what triggers the code, or whether it ever runs, and MUST say that the evidence shows what the repository contains, not what the application does when running.
- **FR-011**: Each item MUST keep the markers the list view shows: status when not confirmed, local, and Git-ignored. Status, ownership and the reasons for it MUST be worded as on the graph and in the list view.

**Applications and ownership**

- **FR-012**: The inspector MUST name every application the dependency is attributed to, telling apart applications with the same name, and group the evidence by application. Applications are in the order the list view has them; each one's evidence is in order of folder, file, line and column; evidence belonging to none follows, shared before unattributed.
- **FR-013**: For each application it MUST say how the link was established: from the application's own files, from files its project includes from elsewhere, only through a named library, or only because code reads a setting by a matching name. Where there are several, it MUST state the most direct, in that order, and mark each piece of evidence that comes through a library or a setting name.
- **FR-014**: Evidence that belongs to no application MUST be listed apart from the applications, labelled Shared or Unattributed with the reason. A dependency with no application MUST be so labelled at the top.
- **FR-015**: The inspector MUST NOT present anything inferred, unresolved, shared or unattributed as confirmed, and MUST NOT add a confidence score that the analysis did not produce.

**Source navigation**

- **FR-016**: Every evidence item, from configuration or from code, MUST offer an action that opens its file in VS Code with the cursor at its line and column, or as near as is known. A declaration elsewhere has its own action.
- **FR-017**: A file opened from the inspector MUST open beside OutboundLens, not over it, so that the graph and the inspector stay visible. Opening further items MUST reuse that place rather than adding another each time, each replacing the one before unless the developer has kept or edited it, as VS Code does with previews. Files opened from the list view still open where they do today.
- **FR-030**: The list view MUST offer to open configuration entries as well as code references.
- **FR-028**: Clicking an evidence item or pressing Enter on it MUST open the file and move the cursor into it. Pressing Space on it MUST show the file at that line while focus stays on the item. Both apply to a declaration's action too. The inspector MUST say in visible text what Enter and Space do. The list view's keys are unchanged.
- **FR-029**: When the developer opens or shows evidence, from the inspector or the list view, in a file whose contents are no longer what the scan read, including by unsaved edits, they MUST be told that it has changed and that the line may no longer be right, and be offered a new scan. The recorded line MUST still be opened; OutboundLens MUST NOT guess where it has moved. The warning MUST NOT take focus and MUST be announced to screen readers. It is given each time, but there is never more than one for the same file on screen. While a scan is running it is given without the offer. A file whose contents are as the scan read them MUST NOT be warned about, with one exception: a file written while the scan was running may be, even if its contents ended up the same, because what the scan read cannot then be known.
- **FR-018**: Only files that are evidence in the results being shown, inside the open workspace, can be opened this way. A path that leads outside the workspace, including through a link, MUST NOT be opened. If a file cannot be opened, for this or any other reason, the developer MUST be told so and offered a new scan (without the offer while a scan is running), and the view MUST stay as it was.
- **FR-019**: After opening a file and returning, the selection, the zoom and position of the graph, moved nodes, the open inspector and how far it was scrolled MUST be as they were.
- **FR-031**: When a new scan changes the inspector while focus is in it, focus MUST stay on the same piece of evidence if it is still there, and otherwise move to the inspector's heading. If the inspector closes, focus MUST move to the graph.

**Accessibility, safety and separation**

- **FR-020**: Everything in the inspector MUST be usable by keyboard: moving into it from the selected node with Tab, back to that node with Shift+Tab without closing it, through its contents, opening or showing any item (FR-028), and closing it, which returns focus to the node. Selecting a node MUST NOT move focus by itself.
- **FR-021**: The inspector MUST have headings and labels that a screen reader can follow, announce the dependency's name and how many pieces of evidence it has when it opens or changes to another, and be readable in light, dark and high-contrast themes without relying on colour alone.
- **FR-022**: All text from the repository MUST be shown as plain text, only in its already-masked form, wherever it appears: headings, evidence, announcements and warnings. The inspector MUST NOT show the contents of files, and nothing is sent anywhere.
- **FR-023**: The inspector MUST show only what is in the scan's results. It MUST NOT analyse anything itself, and the graph MUST gain no new kinds of node or line.

**Documentation and tests**

- **FR-024**: How to use the inspector, its keyboard controls and what its evidence does and does not show MUST be documented for users.
- **FR-025**: Automated tests MUST cover what the inspector shows for each kind of dependency and evidence, missing class and method, shared and unattributed ownership, selection changes, source navigation from the inspector and the list view and its failures (including a link leading outside the workspace), the changed-file warning, keyboard operation and safe rendering.

**Out of scope**

- **FR-026**: This feature MUST NOT include search or filters (Feature 7), automatic re-scanning (Feature 8), inspecting application nodes, editing or correcting findings, showing code inside OutboundLens, or exporting.

### Key Entities

- **Inspected dependency**: The selected dependency with its name, category, product, status, masked address, ownership and evidence.
- **Ownership**: Either one application and how the link was established, or no application with whether it is shared or unattributed and why.
- **Evidence item**: One declaration or occurrence: where it is, whether it is configuration or code, its key path or class and method, its status and markers.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: On the reference fixtures, the inspector lists 100% of the evidence the results hold for every dependency, and nothing else.
- **SC-002**: On the reference fixtures, 100% of evidence items with a known line, opened from the inspector or the list view, open the correct file with the cursor on that line.
- **SC-003**: Starting from the graph, a developer can see the line of code or configuration behind a dependency in two actions: select it, then open the evidence.
- **SC-004**: The inspector shows all of a newly selected dependency within 200 milliseconds of its being selected, for a dependency with up to 100 evidence items in a graph of 200 nodes, measured on a development machine whose specification is recorded with the figure.
- **SC-005**: After opening a file and returning, the selection, graph view and inspector are unchanged in 100% of tries.
- **SC-006**: 100% of the actions in FR-020 and FR-028 can be completed with a keyboard alone.
- **SC-007**: None of the planted canary secrets appears anywhere in the inspector or in anything stored about it.
- **SC-008**: On the reference fixtures, opening evidence in a file edited since the scan gives the warning in 100% of tries, and in an unedited file in none.
- **SC-009**: With 500 evidence items, all are listed within 1 second of the dependency being selected.

## Constitution Check

| Principle | How this feature complies |
|---|---|
| I — Product integrity | No new node or line kinds; class and method appear only as evidence context (FR-023, FR-009). |
| II — Evidence-based analysis | Everything shown is evidence with its location and status; nothing about runtime behaviour or callers; uncertainty is labelled (FR-006, FR-010, FR-015). |
| III — Local-first privacy and security | Masked text only, shown as plain text; only evidence files can be opened (FR-018, FR-022). |
| IV — Architectural discipline | The inspector is a view of the results and analyses nothing (FR-023). |
| V — Test-first engineering | Required test coverage is stated (FR-025). |
| VI — Quality and operational excellence | Keyboard, screen reader, themes, clear failure messages and measured response (FR-018, FR-020, FR-021, SC-004). |
| VII — Specification and change governance | Scope is bounded to Feature 6 (FR-026). |

No constitutional exceptions are requested.

## Assumptions

- "Attribution confidence" means what the results already say: whether each piece of evidence is confirmed, inferred or unresolved, and how each application link was established. No new score is introduced.
- The inspector is for dependency nodes only, as the product requirements describe it. Application nodes keep the bar they have today.
- The inspector replaces the short description under the graph when a dependency is selected.
- The list view changes only as FR-029 and FR-030 say. The inspector is reached from the graph.
- The scan already records what the inspector needs, including containing class and method where they can be established. This feature does not change what is discovered.
- The inspector's open state and scroll position are kept only while VS Code is open, like the rest of the graph view.
- The reference fixtures are those used by Feature 5, extended where needed so that between them they hold code with neither a known class nor method, code with a method but no known class, code with a class but no known method, a dependency with evidence both under an application and under none, a shared one, an unattributed one and one reached through a library. A link by setting name alone cannot arise from today's analysis, so it is tested with constructed results, as in Feature 5.
