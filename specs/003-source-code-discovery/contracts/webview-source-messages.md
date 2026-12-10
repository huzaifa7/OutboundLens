# Contract: Webview Messages and View for Source References

Extends [the Feature 1 messages](../../002-config-discovery/contracts/webview-scan-messages.md).

| Type | Direction | Payload |
|---|---|---|
| `webview/openSource` | Webview → Host | `{workspaceFolder: integer, findingId: 32 hex, target: "use" \| "declaration"}`. No paths, lines or other properties |
| `host/scanResults` | Host → Webview | Adds required `sourceFindings: SourceFinding[]` |

## Host handling of `webview/openSource`

| Condition | Outcome |
|---|---|
| Finding is in the held results | Open the file in the editor with the cursor at the line and column |
| Not found, or `declaration` with no `declaredAt` | Reject and log type and reason only |
| File can no longer be opened | Show "This file is no longer available. Scan the workspace again." No path in the log |
| Line is beyond the end of the file | Open at the last line |

## View

- The command and button stay as they are. The progress title becomes "OutboundLens: scanning workspace".
- Sections in order: **Dependencies** and **Unresolved** (configuration, as today), **Source references**, **Problems**.
- **Source references (n groups)**: each group shows label, category, status, occurrence count, masked value and the tags "Local" / "Git-ignored".
- Each group is a native disclosure. Each occurrence is a button reading `path:line`, followed by `Type.Member` when known and the API. When the workspace has more than one folder, the button text starts with the folder name. A second button, "Declared at path:line", appears when `declaredAt` exists.
- A group with one occurrence is shown expanded.
- A fixed note under the heading: "References found in source code. They do not show that the code runs."
- Keyboard operable, text labels not colour alone, theme variables only, repository text rendered as text nodes.
- The empty state "nothing found to scan" applies only when both configuration and source file counts are zero.
