# Contract: Inspector View

What the developer sees and can do. Data: [data-model.md](../data-model.md).

## Placement

| View width | Where | Scrolling |
|---|---|---|
| 900 px or more | Right of the graph, 22rem wide, as tall as the graph | The inspector scrolls on its own |
| Under 900 px | Below the graph, between 200 px and 60% of the view's height | The inspector scrolls on its own |

The width is the Webview's. The graph is never less than 320 px tall. Long text wraps; nothing is shortened; the page never scrolls sideways.

The toolbar stays above the graph; the legend and the evidence-not-proof note stay below both.

## Contents, in order

1. **Heading**: the dependency's name. **Close** and **Show in list** buttons.
2. **Facts**: category and product; status; **Shared** or **Unattributed** if no application has it; the masked address, or "Refers to: …" for an unresolved dependency.
3. **The note**: "This is what the repository contains. It does not show what the application does when it runs."
4. If `incomplete`: "The scan reached a limit, so this list may be incomplete."
5. **Evidence** heading with the count ("1 piece of evidence", "N pieces of evidence"), and the hint "Enter opens the file. Space shows it and keeps you here."
6. One section per **owner**, headed by the application's name (and project path if needed), then how it is linked:

   | `link` | Text |
   |---|---|
   | `own` | In this application's own files |
   | `included` | In files this application's project includes from elsewhere |
   | `library` | Only through the library *name* |
   | `setting-name` | Only because code reads a setting with the matching name *name* |

7. One section per **unowned group**, headed **Shared** or **Unattributed**, with the reason in the words the list view uses.

With no owners, section 6 is absent and nothing names an application as having it.

## One evidence item

| Line | Configuration | Code |
|---|---|---|
| Open action | `path:line:column` (folder name first when there are several) | the same |
| Tags | "Configuration"; status if not confirmed; Local; Git-ignored; environment | "Source"; status if not confirmed; Local; Git-ignored |
| Context | "Key: *key path*" | "Class: *name*" and "Method: *name*", or "Class and method not known"; with only one known, that one and "Class not known" or "Method not known" |
| More | Masked value if it differs; "Refers to: …" | The kind of reference; "Refers to: …"; "Declared at path:line" as a second open action |
| Link | "Through *library*" when so | "Through *library*"; "Matched by setting name: *name*" |

Nothing says or implies who calls the method, when it runs or whether it runs.

## Keyboard

| Key | Where | Does |
|---|---|---|
| Tab / Shift+Tab | Graph ↔ inspector | The inspector follows the graph in the tab order; Shift+Tab from its first control returns to the selected node and leaves it open |
| Enter, click | An open action | Opens the file and moves into it |
| Space | An open action | Shows the file; focus stays |
| Escape | Anywhere in the inspector | Closes it and returns focus to the node |

Selecting a node never moves focus. Closing, by **Close** or Escape, clears the selection.

## Screen readers

The inspector is a labelled region ("Dependency inspector") with the name as its heading and a heading per section. When it opens or changes to another dependency it announces "*name*, N pieces of evidence" politely.

## Themes

Theme variables only. Status, ownership and origin are words, never colour alone. High contrast uses the contrast border to separate sections.

## When it changes

| Event | Inspector |
|---|---|
| Another dependency selected | Shows it, scrolled to the top |
| Application selected, or selection cleared | Closes |
| New scan finishes, dependency still there | Shows the new results |
| New scan finishes, dependency gone | Closes |
| Scan running, failed or cancelled with earlier results held | Shows the earlier results |
| View hidden or reopened | As it was, including scroll |
| Switched to the list (including **Show in list**) and back | As it was, including scroll |

If focus is in the inspector when new results arrive, it stays on the same evidence item, or moves to the heading if that item has gone; if the inspector closes, focus moves to the graph.

Narrowing the graph, and the small pan that keeps the selected node in view, neither re-open the view (F5 FR-035) nor count as the developer panning (F5 FR-017).
