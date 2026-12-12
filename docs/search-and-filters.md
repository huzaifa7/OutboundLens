# Search and filters

The search box and the filters above the graph and the list narrow what you see to the dependencies you are looking for. They work on results you already have: nothing is scanned again, and no file is read.

## The controls

| Control                          | What it does                                                                                                                                                                                                    |
| -------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Search dependencies**          | Shows only the dependencies whose name, address or file path contains what you type.                                                                                                                            |
| **Category**                     | One checkbox each for HTTP/API, Database, Messaging, Cache and Storage. With none ticked every category is shown. With some ticked, only those. A category the results have nothing of says "(none)".           |
| **Include Other / Unclassified** | Ticked at first. Untick it to leave out dependencies that could not be given a category. While a category is ticked it has no effect, because unclassified dependencies are not shown then, and a note says so. |
| **Reset search and filters**     | Clears the search, the categories and the option. It is greyed while there is nothing to clear, and stays where it is.                                                                                          |

A line below the controls always says what you are looking at, for example: "Showing 12 of 40 dependencies. Category: Database, Messaging. Search: “orders”. 2 applications hidden." The 40 counts every dependency in the results. A screen reader reads the line when it changes.

## How they combine

A dependency is shown when it passes **every** part that is on: its category is one of those ticked, and it matches the search. Unclassified dependencies are shown only when no category is ticked and the option is ticked.

An application is shown while something is filtered only if a shown dependency connects to it. The line says how many applications are hidden. Searching for an application's name finds dependencies, not the application.

## What the search matches

- The **name** the graph shows on the node.
- The **address** the inspector shows for the dependency. Passwords and keys are masked there, so you can only find the masked text.
- The **path** of any file that is evidence for the dependency, whichever application has it, relative to its workspace folder. `\` and `/` are the same, so `src\Api` and `src/Api` find the same files.

Capital letters do not matter. Spaces at the start and end are ignored. What you type is a fragment, not a pattern: `.*` finds a dependency with those characters in it, and `orders db` does not find `orders-db`. The search stops at 500 characters. The names of applications are not searched.

## The graph and the list

The same search and filters apply to both. Switching between them keeps them.

In the graph, the nodes that stay shown **stay exactly where they are**: nothing is closed up to fill the gaps, and the view does not zoom or pan by itself. A node you had moved is where you left it when it comes back. **Fit to view** frames only what is shown. The legend lists only the categories that are shown.

In the list, applications and dependencies that are hidden are left out, and so are Shared and Unattributed dependencies that do not match. Findings the analysis has not yet put into a dependency ("Not yet organised") have no category, so they are hidden while a category is ticked; otherwise they follow the option and the search, and they are not counted in the numbers.

When nothing matches, the view says **No dependencies match.** and offers the reset.

## The selection and the inspector

If you have a dependency selected and a filter hides it, it is deselected and its inspector closes. The line says "Selection cleared because of the filter." until you next change a filter or select something. Resetting does not select it again. An application you have selected stays selected while a shown dependency connects to it.

## Using it with the keyboard and a screen reader

Tab goes to the search, then the categories in the order of the legend, the unclassified option and the reset, then the graph, which is one stop as before. Arrow keys in the graph skip nodes that are hidden. Typing is announced once, a moment after you stop; ticking a box is announced at once. The reset in the "No dependencies match." message moves the keyboard back to the search when you use it.

Categories are named in words everywhere, in the filter, the legend and on each node; the coloured square is only an extra.

## What is remembered

The categories ticked, the option and the text you typed are kept while the panel is hidden, closed and opened again, and when a new scan finishes. They are forgotten when the window is reloaded or VS Code is closed, and when no folder is open. They are held in memory only, never written to disk, and the text you type is never written to the log.
