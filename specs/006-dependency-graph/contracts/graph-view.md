# Contract: The Graph View

What the user sees and can do. Data rules are in [data-model.md](../data-model.md).

## Panel layout

1. Title and the existing **Check analyzer** and **Scan workspace** / **Cancel** buttons, with the scan announcement.
2. A two-option switch: **Graph** (selected at first) and **List**.
3. The selected view. **List** is today's results view, unchanged apart from being a target for "Show in list". During a re-scan it shows the same earlier results as the graph (FR-028).

The graph view is: any state message, the toolbar, the canvas, the legend, and the sentence "A line shows evidence found in your code or configuration. It does not show that the application calls the dependency." (FR-006). The canvas fills the remaining height, at least 320 px.

## Nodes

| | Application | Dependency |
|---|---|---|
| Shape | Rounded, heavier border | Square corners, category colour bar on the left |
| Line 1 | Name | Name |
| Line 2 | Kind (and project path if the name is shared) | Category · Product (and where the first evidence is, if that is still not unique) |
| Badge | — | "Inferred" or "Unresolved"; "Shared" or "Unattributed" |
| Border | Solid | Solid; status is the badge, never a dashed border (FR-031) |
| Zoom below 0.5 | Rounded outline, no text | Filled with the category colour, no text |

Long text is cut with an ellipsis. On hover, focus and selection a screen-size label shows the full name, category or kind, status when not confirmed, and Shared or Unattributed (FR-027). All text is rendered as text (FR-022).

## Lines

Application's right edge to dependency's left edge. Solid if direct, dashed if indirect. With a node selected, it gets a thicker outline and its lines are drawn heavier; they and the nodes they reach stay at full strength and everything else is faded.

## Selection bar

When a node is selected: its full name, category (for an application, its kinds) and status; for an application, how many dependencies it has (“No dependencies”, “1 dependency”, “N dependencies”; FR-036); for a shared or unattributed dependency, the reasons; **Show in list**; **Clear selection**. It is not an inspector: no evidence is shown (Feature 6).

When a scan's results arrive (complete or partial) and the graph view is selected, the Graph/List switch is scrolled to the top of the panel (FR-037).

**Show in list** switches to the list view and moves focus to the node's entry (for a dependency, its first appearance).

## Toolbar

**Zoom in**, **Zoom out**, **Fit to view**, **Reset view**, **Re-arrange**, **Hide legend** / **Show legend**. The legend is shown at first. Everything stays usable at 320 px wide.

- Fit to view: all nodes visible.
- Reset view: fit, and clear the selection.
- Re-arrange: forget moved positions, arrange automatically, fit.

## Mouse

Drag the background to pan, wheel to zoom, click a node to select, click the background to clear, drag a node to move it. Lines cannot be created, removed or selected.

## Keyboard

The canvas is one tab stop; focus enters on the selected node, or the first application, or the first node. If the graph is replaced, focus stays on the same node if it still exists and otherwise on the canvas. Switching from the list back to the graph returns focus to the node it was on.

| Key | Action |
|---|---|
| ↑ ↓ | Previous or next node in the column |
| ← → | Nearest node in the column to the left or right |
| Enter, Space | Select |
| Escape | Clear selection |
| Shift + arrows | Move the focused node |
| Ctrl + arrows | Pan |
| `+` `-` | Zoom |
| `0` | Fit to view |

Focus is always visible, and the view pans to keep the focused node on screen.

## Opening view

Used when no viewport is remembered: on first showing, and when the nodes change (FR-035). Zoom is what fits the whole graph, kept between 0.5 and 1. A direction that fits is centred; one that does not starts 16 px from the first node. Fit to view, Reset view and Re-arrange fit everything, down to zoom 0.02.

## Spoken description

Each node: name; "application" or "dependency"; for a dependency its category, product, status and "shared" or "unattributed"; where the node shows a project path or a file and line to tell it apart, "in …" (application) or "found in …" (dependency); then "uses …" or "used by …" listing the names joined to it, each followed by "indirectly" where the line is dashed; "no connections" if none. Lists longer than ten end with "and N more" (FR-033).

## Legend

One row for each category present, and rows for: application, dependency, solid line, dashed line, inferred, unresolved, shared or unattributed.

## Colours and themes

Category colours are Feature 4's (`--vscode-charts-blue`, `purple`, `orange`, `red`, `green`; `--vscode-descriptionForeground` for Other). Everything else uses VS Code theme variables. In high-contrast themes nodes and lines use `--vscode-contrastBorder` and `--vscode-contrastActiveBorder`, except a dependency's left bar, which keeps its category colour so that it matches the legend; faded nodes and lines are drawn at 0.6 opacity instead of 0.25. React Flow's own colour variables are mapped to these.

## Links

React Flow's small credit link is left in place. It is fixed, carries nothing about the repository and is only followed if the developer chooses to (FR-022).
