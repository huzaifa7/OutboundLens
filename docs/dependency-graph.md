# The dependency graph

After a scan, OutboundLens shows your applications and the external dependencies found for them as a graph. The same results are also available as a list: use the **Graph** and **List** buttons to switch.

## Reading the graph

| What you see                                   | What it is                                                                             |
| ---------------------------------------------- | -------------------------------------------------------------------------------------- |
| A rounded box, on the left                     | One of your [applications](application-attribution.md), with its kind                  |
| A square box with a coloured bar, on the right | One external [dependency](dependency-classification.md), with its category and product |
| A solid line                                   | Evidence for the dependency is in the application's own files, or in files it includes |
| A dashed line                                  | All the evidence comes through a library, or was matched by a setting name             |
| **Inferred**                                   | The destination was worked out from indirect evidence                                  |
| **Unresolved**                                 | The destination could not be determined                                                |
| **Shared** or **Unattributed**                 | No one application can be shown to have it, so it has no line. Select it to see why    |

Dependencies are grouped by category: HTTP/API, Database, Messaging, Cache, Storage, then Other / Unclassified. The category is always written on the node as well as shown by colour, and the legend under the graph lists the categories present.

Where two things have the same name, the node also says which is which: the project path for an application, or the file and line of the first evidence for a dependency.

### What a line means

A line shows evidence found in your code or configuration. It does not show that the application calls the dependency. OutboundLens reads your files; it does not run your code or connect to anything.

Lines only join an application to a dependency. A line that passes behind a node on its way to another one does not join them: select a node to see only its own lines.

## Using the graph

| To                    | With a mouse         | With the keyboard                            |
| --------------------- | -------------------- | -------------------------------------------- |
| Get to the graph      |                      | Tab; the graph is a single stop              |
| Go to another node    |                      | Arrow keys                                   |
| Select a node         | Click it             | Enter or Space                               |
| Clear the selection   | Click the background | Escape, or **Clear selection**               |
| Move a node           | Drag it              | Shift with an arrow key                      |
| Move around the graph | Drag the background  | Ctrl (⌘ on macOS) with an arrow key          |
| Zoom                  | Scroll               | `+` and `-`, or **Zoom in** and **Zoom out** |
| See the whole graph   |                      | `0`, or **Fit to view**                      |

Selecting a node highlights it, its lines and the nodes they reach, and fades the rest. Selecting a dependency opens the [inspector](dependency-inspector.md), with every piece of evidence for it and links that open each in the editor. Selecting an application shows a bar under the graph saying how many dependencies it has. In both, **Show in list** opens the list at that item.

**Reset view** clears the selection and shows the whole graph, leaving nodes where you put them. **Re-arrange** also puts every node back in its automatic place.

The graph opens with names readable, so a large one does not all fit: drag to see the rest, or choose **Fit to view**. When you zoom far out, nodes are drawn without text. Point at a node, or move to it or select it, to see its label.

## What is remembered

While VS Code is open, the panel remembers which view you were using, the selection, where you moved nodes, how far you had zoomed and how far down the inspector you were, even if you close the panel. A new scan keeps these for everything it finds again. Nothing is saved to disk, and all of it is forgotten when VS Code closes or the workspace has no folder.

## While scanning

During a new scan the graph and the list keep showing the earlier results, and say so. They are replaced when the scan finishes. If you cancel it, or it fails, the earlier results stay.

If there is no graph to draw, the panel says why: not scanned yet, no folder open, still scanning, not a supported repository, nothing found, or the scan failed. If a scan had problems, the graph says that the results may be incomplete and offers **See problems**.

## Limitations

- Only applications and external dependencies are shown, not libraries, projects or the files in between.
- The automatic arrangement does not try to avoid crossing lines, and lines can pass behind nodes.
- You cannot add, remove or edit nodes or lines.
- The graph is only as current as the last scan; see [Scanning, refreshing and out-of-date results](analysis-lifecycle.md).
- You cannot export the graph as an image. [Search and filters](search-and-filters.md) narrow it by name, address, file and category.
- A very large graph is only readable zoomed in.
