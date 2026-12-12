# The dependency inspector

The inspector shows everything a scan found about one dependency: what it is, which of your applications have it, and the exact places in your files that show it.

## Opening it

Select a dependency in the [graph](dependency-graph.md), by clicking it or with Enter or Space. The inspector opens to the right of the graph, or below it when the view is narrow.

Selecting another dependency changes what it shows. **Close**, Escape, or clicking the graph's background closes it. Selecting an application closes it too. A [search or filter](search-and-filters.md) that hides the selected dependency closes it too, and says so. **Show in list** takes you to the same dependency in the list.

## What it shows

At the top: the dependency's name, category and product, its status, and its address with any secrets masked. An unresolved dependency has no address, so the inspector says what it refers to instead, such as a configuration key or an environment variable.

| Status         | Meaning                                  |
| -------------- | ---------------------------------------- |
| **Confirmed**  | The destination is written in a file     |
| **Inferred**   | It was worked out from indirect evidence |
| **Unresolved** | It could not be determined               |

Below that is every piece of evidence, grouped by who has it.

### Each piece of evidence

Each one starts with the file, line and column.

- **Configuration** evidence gives the setting's key, and the environment if the file is for one.
- **Source** evidence gives the class and method the code is in, and what kind of reference it is. Where a class or method cannot be told, it says so rather than guessing.
- **Local** and **Git-ignored** mean the file is meant for your machine, or is not committed.
- Where a value is declared somewhere other than where it is used, a second link opens the declaration.

If the scan reached one of its limits, the inspector says that the list may be incomplete.

### Who has it

Each application has its own section, which says how it is linked to the dependency:

| It says                                                         | Meaning                                                             |
| --------------------------------------------------------------- | ------------------------------------------------------------------- |
| In this application's own files                                 | The evidence is in the application's project                        |
| In files this application's project includes from elsewhere     | The project pulls in files from outside its folder                  |
| Only through the library _name_                                 | The evidence is in a library the application references             |
| Only because code reads a setting with the matching name _name_ | Code reads a setting by name, and configuration gives it an address |

Where an application has more than one of these, the most direct is shown, and each piece of evidence that arrived through a library or a setting name says so.

Evidence that no application can be shown to have is listed under **Shared** or **Unattributed**, with the reason. See [applications and their dependencies](application-attribution.md).

## Opening the files

| To                                    | With a mouse | With the keyboard      |
| ------------------------------------- | ------------ | ---------------------- |
| Open a file and go to it              | Click it     | Enter                  |
| Show a file and stay in the inspector |              | Space                  |
| Go from the graph into the inspector  |              | Tab                    |
| Go back to the graph, leaving it open |              | Shift+Tab from the top |
| Close it                              | **Close**    | Escape                 |

Files open beside OutboundLens, with the cursor on the line, so the graph stays in view. They share one preview tab until you edit one or keep it open. Space lets you step through the evidence: press it, Tab to the next, press it again.

Configuration entries in the list view open too, in the same way as code references there.

## When a file has changed

OutboundLens remembers what each file held when it was scanned. If you open evidence in a file that has changed since, including by edits you have not saved, it opens at the line recorded by the scan and warns you that the line may no longer be right, with **Scan again**. It does not guess where the code has moved to.

A file written while the scan was running is treated as changed, even if its contents ended up the same.

If a file can no longer be opened, because it was moved or deleted, or now leads outside the workspace, OutboundLens says so and offers a new scan.

## What it does not show

The inspector shows what your repository contains. It does not show what your applications do when they run: whether a method is ever called, who calls it, or whether the address is reached. OutboundLens does not run your code or connect to anything.

Secrets are masked in the inspector. The files you open from it are your own, shown as they are.
