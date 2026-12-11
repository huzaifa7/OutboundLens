# Contract: The filter controls

What the Webview shows above the graph and the list. Everything is React text; nothing from the repository is HTML.

## Layout

One group, `role="search"`, named "Search and filters", shown when there are results to filter. Above both the graph and the list, so switching views does not move it. Below 900 px wide it wraps; at 320 px nothing scrolls sideways (FR-022).

| Control | Element | Accessible name | State |
|---|---|---|---|
| Search | `input type="search"` | "Search dependencies" | Its text. At most 500 characters |
| Categories | a `fieldset` with legend "Category", one checkbox each | The category's name, as text | Checked or not |
| Unclassified | checkbox | "Include Other / Unclassified" | Checked at first |
| Reset | button | "Reset search and filters" | `aria-disabled` while nothing is active |

- A category with no dependencies in the results is still shown, with "(none)" after its name, and its checkbox does nothing useful but is still operable (FR-010). The unclassified option likewise says "(none)".
- While a category is on, the unclassified option stays shown and keeps its setting, and a line beside it says "Not shown while a category is on." (FR-002).
- The reset uses `aria-disabled`, not `disabled`, so that focus is never dropped when it becomes unavailable. After it is used, focus stays on it. The reset in the empty message goes away when used, and focus then moves to the search.
- The tab order is search, categories in the order of the legend, unclassified, reset, then the graph, which is one stop as before.

## Indication (FR-007)

One line, always present, in a polite live region:

- Nothing active: "Showing all 40 dependencies."
- Otherwise: "Showing 12 of 40 dependencies. Category: Database, Messaging. Unclassified: left out (3 hidden). Search: “orders”. 2 applications hidden." The number hidden by the option is given only while no category is on. 40 counts every dependency in the results.

When a filter change has cleared the selection, the line also says "Selection cleared because of the filter." in visible text, until the filters or the selection next change; the same sentence is announced. Only the parts that apply are given. The search text is shown as plain text, in full. When nothing matches, the line says so and the empty message below it offers the same reset.

## Announcements (FR-019, R7)

The live region updates once, 300 ms after the developer stops typing (within the 1 second FR-019 allows), and at once for the other controls. "Selection cleared because of the filter." is added when a filter hid the selected node. Focus is never moved by an announcement.

## Empty states

- Nothing matches: the graph area (or the list) says "No dependencies match." with a button "Reset search and filters". The message is announced when it appears. The list says the same, and the same for applications hidden (FR-015).
- No results at all: the controls are absent, and the existing messages are unchanged.

## Themes

Only VS Code theme variables are used. An active filter is marked by text and by a mark that is not colour alone. Text is at least 4.5:1 and borders, focus indicators and marks at least 3:1 in light, dark and both high-contrast themes (research R8).
