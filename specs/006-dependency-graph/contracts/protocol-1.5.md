# Contract: Protocol 1.5

Changes to the JSON Schemas in `src/contracts/schemas/`. The major version is unchanged; everything is optional or new. Field rules are in [data-model.md](../data-model.md).

## `scan-summary.schema.json`

New optional `projectFilesFound` (integer, minimum 0): C# project files (`.csproj`) found in the workspace. The analyzer sends it for every workspace scan. A host or Webview that does not receive it MUST NOT report a repository as unsupported.

## `webview-message.schema.json`

### `host/scanStatus`

New optional `showingEarlierResults: true`. Meaning: the results the Webview holds are from an earlier scan than the status describes. Present only with `running`, `failed` or `cancelled`.

When a re-scan completes, the host sends `host/scanResults` with `reset: true` and the complete new results **before** the `host/scanStatus` that says `complete` or `partial`.

### `webview/saveGraphView` (new, Webview → Host)

```json
{
  "protocolVersion": "1.5",
  "type": "webview/saveGraphView",
  "payload": {
    "view": "graph",
    "selectedId": "0123456789abcdef0123456789abcdef",
    "moved": [{ "id": "0123456789abcdef0123456789abcdef", "x": 120, "y": 40 }],
    "viewport": { "x": 10, "y": 20, "zoom": 0.8 }
  }
}
```

- `view` and `moved` are required; `selectedId` and `viewport` are optional.
- No other properties; no strings except the identifiers and `view`.
- The Webview sends it after a selection or view change, after a node is dropped, and after panning or zooming stops (not during).

### `host/graphView` (new, Host → Webview)

Same payload. Sent after `webview/ready`, before the scan status and results.

## Trust boundary

Both new messages are added to the allow-lists on both sides and validated like every other message. The host stores the payload in memory only and never logs it.
