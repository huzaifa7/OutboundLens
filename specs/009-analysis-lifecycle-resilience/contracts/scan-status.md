# Contract: Scan status, protocol 1.8

The existing `host/scanStatus` message gains two optional fields. Nothing else in it, or in the analyzer protocol, changes.

```jsonc
{
  "protocolVersion": "1.8",
  "type": "host/scanStatus",
  "payload": {
    "state": "complete",
    "summary": { /* as before */ },
    "resultsAt": "2026-12-12T14:32:05Z",   // when the results now shown were produced
    "outOfDate": true                      // only ever true; absent means not known to be
  }
}
```

- Both are optional, so a 1.7 Webview and a 1.8 host still agree on the major version, 1.
- `resultsAt` matches the pattern of an ISO 8601 UTC date-time with a `Z`. It is a time and nothing else.
- `outOfDate` has `"const": true`, like `showingEarlierResults`.
- The status is republished when only `outOfDate` changes, and is replayed to a panel that opens, as it is today, so a reopened panel shows the same age and notice.
- No path, file name or count of changed files is sent.

Valid examples: neither field; `resultsAt` alone; both; with `showingEarlierResults`. Invalid: `outOfDate: false`; `resultsAt` that is not a date-time; a number for `resultsAt`; an unknown property.
