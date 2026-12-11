# Research: Dependency Inspector and Source Navigation

**Date**: 2026-12-11. Decisions behind [plan.md](plan.md). Nothing in the Technical Context was left unresolved.

## R1 — The inspector is built in the Webview from the results it already has

**Decision**: A pure function, `inspect(results, dependencyId)`, turns the held results into what the inspector shows. No new analyzer output and no new message to fetch details.

**Rationale**: The results already carry every field the spec needs: location, `configKeyPath`, `containingType`, `containingMember`, `api`, `declaredAt`, `status`, `references`, and for ownership the attribution's `via`, `library`, `matchedBySettingName` and the unassigned records. The function is testable without a browser.

**Detail**: `organise()` merges an application's records and drops `via`, so `inspect` reads the attribution records itself to say how each link was established (FR-013).

**Alternatives considered**: Asking the host for details on each selection (a round trip for data the Webview holds); having the analyzer precompute a per-dependency view (a second shape for the same facts).

## R2 — Right or below is decided by CSS at 900 pixels

**Decision**: The canvas and the inspector share one grid. A media query at `min-width: 900px` puts the inspector in a second column; otherwise it follows the canvas. The inspector is its own scroll area in both layouts.

**Rationale**: The Webview's viewport is the view, so a media query measures exactly what FR-027 says. The same element stays in the page when the width changes, so it keeps its contents, focus and scroll position with no code.

**Detail**: When the inspector appears at the side, the canvas narrows and could cover the selected node. The graph then pans by the least amount that shows it (FR-003), using what keyboard focus already does.

**Alternatives considered**: Measuring in script and rendering two layouts (loses scroll and focus when it switches); a container query (measures the padded content, not the view).

## R3 — Which editor column a file opens in

**Decision**: The host picks the column from the open editor groups, in this order: the group last used by the inspector, if it still exists and is not OutboundLens's; the nearest group to the right of OutboundLens; the nearest to the left; otherwise a new group beside it. The file opens as a preview tab. `preserveFocus` is set when the developer pressed Space.

**Rationale**: `ViewColumn.Beside` alone is relative to whichever group is active, so after the developer has clicked into the file it can open yet another group. Choosing explicitly gives "reuse that place" (FR-017) and never covers OutboundLens.

**Alternatives considered**: Always `ViewColumn.Beside` (can multiply groups); a fixed column two (covers OutboundLens when it is in column two).

## R4 — One way to open any evidence

**Decision**: The existing `webview/openSource` message is extended with two optional fields, `placement` (`beside` or `same`, default `same`) and `keepFocus` (default false). The host looks the id up among both configuration and code findings. A configuration finding with no line opens at the top.

**Rationale**: The Webview still sends only ids; paths and positions still come only from the host's results, with the same inside-the-workspace check. The list view gets configuration opening (FR-030) from the same change.

**Alternatives considered**: A second message for the inspector or for configuration (two paths to secure and test).

## R5 — Knowing that a file has changed since the scan

**Decision**: The host fingerprints each file that has evidence, as the batch naming it arrives: a SHA-256 of its bytes, and whether it was modified after the scan started. When evidence is opened, the file counts as changed if any of these is true:

- the document has unsaved edits;
- it was modified between the scan starting and the fingerprint being taken;
- its bytes now give a different hash;
- it could not be read when fingerprinted.

Fingerprints are kept with the results they belong to (so earlier results kept during a re-scan keep theirs), in memory only, never logged and never sent to the Webview.

**Rationale**: Comparing content means saving without changing, or touching a file, gives no false warning (FR-029). The modification-time check closes the gap between the analyzer reading a file and the host hashing it. The analyzer and its protocol stay unchanged.

**Limitation**: A file rewritten with identical content *while* the scan runs is reported as changed. FR-029 allows exactly this.

**Links**: Before opening, the host also resolves the file's real path and refuses one outside the workspace folder (FR-018). Today's check compares the written path only.

**Alternatives considered**: Modification time alone (warns after a branch switch and back, or a plain save); the analyzer sending a hash of what it read (exact, but changes the analyzer, its protocol and both file readers for the same user-visible result); a file watcher (misses changes made while VS Code is not watching, and needs more state).

## R6 — The warning is a VS Code notification

**Decision**: A non-modal warning with a **Scan again** button, given every time. The host does not track which warnings are showing.

**Why not track them**: VS Code does not tell an extension that a warning has slid into the notification centre, only that it was dismissed, so holding one back until then would leave later opens silent. It also replaces a notification identical to an earlier one, so they never stack. Both were tried in VS Code 1.150 (evidence/validation.md).

**Rationale**: It does not take focus (FR-029), is read by screen readers, and works for the list view too, where the file may cover OutboundLens and a message inside the Webview would not be seen.

**Alternatives considered**: A banner in the inspector (invisible from the list view).

## R7 — Space shows, Enter and click open

**Decision**: Each evidence action is a button. Click and Enter keep the button's own behaviour. Its key handler takes Space, prevents the default click, and sends `keepFocus: true`. A line under the evidence heading says so, and the buttons refer to it with `aria-describedby`.

**Rationale**: Meets FR-028 without custom widgets, and makes the less obvious key discoverable.

**Risk**: Whether focus really stays in the Webview with `preserveFocus` can only be checked in real VS Code; it is a step in [quickstart.md](quickstart.md) and should be tried early.

## R8 — What is remembered

**Decision**: `GraphViewPayload` gains one optional number, `inspectorScroll`. That the inspector is open follows from the selected node being a dependency. Selecting another node resets the scroll.

**Rationale**: Reuses the state Feature 5 already keeps in the host's memory (FR-019).

## R9 — Saying the list may be incomplete

**Decision**: The inspector shows the notice when the scan's diagnostics include `scan.result_limit_reached` or `scan.file_too_large`. The attribution limit needs no notice of its own: that evidence is still listed, as unattributed with its reason.

**Rationale**: Results do not say which dependency a dropped finding would have belonged to, so the honest statement is about the scan.

## R10 — Protocol 1.6

**Decision**: The new fields are optional additions, so the protocol goes from 1.5 to 1.6 in the contracts and in the analyzer's version constant.

## R11 — No new dependencies

The inspector is plain React and CSS; hashing uses Node's `crypto`.
