# Contract: Filter state in the remembered view

**Protocol**: 1.7 (was 1.6). Same-major compatibility is unchanged: a 1.6 peer ignores nothing it needs, because `filters` is optional.

## Change

The graph view message payload (`GraphViewPayload`, used by `webview/saveGraphView` and `host/graphView`) gains one optional property:

```jsonc
"filters": {
  "categories":          ["database", "messaging"],   // enum http-api | database | messaging | cache | storage; no repeats; at most 5
  "excludeUnclassified": true,                         // absent means false
  "search":              "orders"                      // at most 500 characters
}
```

- `additionalProperties` is false on `filters`. Every property is optional. An absent `filters` is the initial state, as is an empty one.
- `other` is not a valid category here; the unclassified option has its own flag.
- Nothing else in the payload changes.

## Behaviour

- The Webview sends the whole payload as today. It sends a category or option change at once, and a change to the search text after 300 ms without typing.
- The host keeps it in memory with the rest of the view, returns it in `host/graphView` when a panel opens, and clears it when the workspace goes (existing behaviour).
- The host does not read `filters`, and does not log any payload.
- A payload that fails validation is rejected, and logged by type and reason only, as today.

## Versioning

`PROTOCOL_VERSION` and the analyzer's `ProtocolVersions.Current` become `1.7`. The analyzer never receives this message.

## Examples to add

Valid: no `filters`; `filters: {}`; one category; all five; `excludeUnclassified` alone; a 500-character search. Invalid: `other` as a category; a repeated category; a sixth entry; a 501-character search; an unknown property; `search` that is not a string.
