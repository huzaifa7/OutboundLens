# Contract: Analyzer Protocol 1.1 — `scanConfiguration`

Extends [protocol 1.0](../../001-repo-extension-foundation/contracts/analyzer-protocol.md). Transport, encoding, the 1 MiB line limit, stderr logging, error codes and `health` are unchanged. The major version stays `1`.

## Request

```json
{"protocolVersion":"1.1","id":"6f1c2b4e-8a1d-4a53-9a0e-2d6f0e7b9c11","method":"scanConfiguration","params":{"workspaceFolders":[{"path":"C:\\work\\shop"}]}}
```

| Param | Rule |
|---|---|
| workspaceFolders | 1–50 entries. No other properties |
| workspaceFolders[].path | Absolute local directory path, ≤4096 characters. The only absolute path in any contract. Never logged |

## Output lines

Zero or more notifications, then exactly one response, all carrying the request `id`.

```json
{"protocolVersion":"1.1","id":"…","progress":{"directoriesVisited":120,"filesAnalysed":14,"findingsSoFar":31}}
{"protocolVersion":"1.1","id":"…","batch":{"findings":[ConfigurationFinding],"diagnostics":[Diagnostic]}}
{"protocolVersion":"1.1","id":"…","result":ScanSummary}
```

- A line with `progress` or `batch` is a notification (`analyzer-notification.schema.json`). A line with `result` or `error` is the response.
- A batch holds at most 100 findings and 100 diagnostics, and is split further if it would exceed the line limit.
- Findings are streamed in order: workspace folder, path (ordinal), line, column.
- Progress is sent at least every 500 ms while work continues.
- The analyzer exits 0 after the response.

Record types: [data-model.md](../data-model.md).

## Host behaviour

| Condition | Outcome |
|---|---|
| Any line fails its schema, has a different id, or arrives after the response | `analyzer.malformed_output`; kill the process; state `failed` |
| Summary counts differ from what was streamed | `analyzer.malformed_output`; state `failed` |
| 30 s without a line, or 10 min total | `analyzer.timeout`; kill; state `failed` |
| User cancels | Kill the process tree; state `cancelled`; no error shown |
| Other failures | As in protocol 1.0 |

Line contents are never logged. The host logs counts, durations and outcome only.

## Conformance

Valid and invalid examples for the request, each notification and the scan response are added under `src/contracts/examples/` and checked by both the TypeScript and C# suites, as in F0.
