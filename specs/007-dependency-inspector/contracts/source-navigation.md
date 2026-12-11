# Contract: Source Navigation

Extends Feature 2's `webview/openSource`. Fields: [data-model.md](../data-model.md).

## What the host does

1. Find the finding by `workspaceFolder` and `findingId` among the **held** configuration and code findings. Unknown → log `unknown_finding` and do nothing.
2. Take the location for `target`. No declaration → log `no_declaration` and do nothing.
3. Resolve the path inside that workspace folder, following any links. Outside, as written or after following them → log `outside_workspace`, do not open it, and tell the developer as in step 4.
4. Open the document. Failure → "This file is no longer available. Scan the workspace again." with a **Scan again** button, left out while a scan is running.
5. Put the cursor at the line and column (counted from 1). A line past the end → the last line. No line → the top.
6. Show it, as a preview, in the column for `placement`, keeping focus where it is if `keepFocus`.
7. If the file has changed since the scan, warn.

No path, hash or file content is ever logged or sent to the Webview.

## Column

| `placement` | Column |
|---|---|
| `same` (list view) | As today |
| `beside` (inspector) | First that applies: the column the inspector used last, if it still exists and is not OutboundLens's; the nearest to the right of OutboundLens; the nearest to the left; a new one beside it |

## Warning

> OutboundLens: This file has changed since the scan, so the line may no longer be right. **[Scan again]**

Non-modal, so it takes no focus and VS Code announces it to screen readers. **Scan again** starts a scan; while one is already running the button is left out. Given each time. VS Code replaces an identical notification, so there is never more than one on screen.

## Messages the host rejects

As today: anything not matching the schema, including an extra property, an unknown `placement` or a non-boolean `keepFocus`.
