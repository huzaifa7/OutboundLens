# Contract: Application View

## Messages

`host/scanResults` gains `applications`, `reviewProjects`, `dependencies`, `attributions` and `unassigned`, required (possibly empty) arrays with the same `reset` and append behaviour as `findings`. No new message type. `webview/openSource` is unchanged.

## View

Replaces the **Dependencies**, **Unresolved** and **Source references** sections.

| Order | Section | Content |
|---|---|---|
| 1 | **Applications (n)** | One native `<details>` per application. Summary: name, type, number of dependencies. Inside: project path, why it is an application, then its dependencies. "No dependencies found." if none |
| 2 | **Shared (n)** | Dependencies with status shared, each with the reason |
| 3 | **Unattributed (n)** | Dependencies with status unattributed, each with the reason and project |
| 4 | **Projects needing review (n)** | Name, path, reason |
| 5 | **Not yet organised (n)** | Only when findings have no attribution: while scanning, or after cancellation or failure |
| 6 | **Problems (n)** | As before |

Empty sections 2–5 are not shown. With no application, section 1 says "No applications found."

## A dependency

Shows its label, masked value, category or kind, status and tags, "From configuration" or "From source", and, when it comes through a library, "Through *name*". It lists each piece of evidence with everything the earlier lists showed: file and line, configuration key or API, containing class and method, environment variant, references, "Declared at". Source evidence is a button that sends `webview/openSource`.

## Wording and access

- A fixed note says a listed dependency is found in the application's files or libraries, not that the application calls it.
- Everything is reachable and operable by keyboard; type, status and origin are text, never colour alone.
- All repository text is rendered as React text nodes.
- The status announcement reads, for example, "Scan complete: 3 applications, 12 dependencies, 2 shared or unattributed."
