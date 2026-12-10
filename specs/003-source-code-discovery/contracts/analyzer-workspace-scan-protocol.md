# Contract: Analyzer Protocol 1.2 — `scanWorkspace`

Extends [protocol 1.1](../../002-config-discovery/contracts/analyzer-scan-protocol.md). Transport, limits, timeouts, cancellation, error codes, `health` and `scanConfiguration` are unchanged. The major version stays `1`.

## Request

Same params as `scanConfiguration`.

```json
{"protocolVersion":"1.2","id":"6f1c2b4e-8a1d-4a53-9a0e-2d6f0e7b9c11","method":"scanWorkspace","params":{"workspaceFolders":[{"path":"C:\\work\\shop"}]}}
```

## Output

Notifications, then one response.

```json
{"protocolVersion":"1.2","id":"…","progress":{"directoriesVisited":120,"filesAnalysed":14,"findingsSoFar":31}}
{"protocolVersion":"1.2","id":"…","batch":{"findings":[ConfigurationFinding],"sourceFindings":[SourceFinding],"diagnostics":[Diagnostic]}}
{"protocolVersion":"1.2","id":"…","result":{"state":"complete","configFilesFound":3,"sourceFilesFound":212,"filesAnalysed":215,"filesSkipped":0,"filesFailed":0,"findingCount":47,"diagnosticCount":0,"durationMs":4120}}
```

| Rule | |
|---|---|
| Order | All configuration findings (folder, path, line, column), then all source findings in the same order |
| Batch | At most 100 of each array; `sourceFindings` is optional; split to stay under 1 MiB |
| Counts | `findingCount` = configuration + source findings streamed. A mismatch is `analyzer.malformed_output` |
| Limit | 10,000 findings in total across both |
| Progress | At least every 500 ms, including while source files are being parsed and before any source finding is sent |

`SourceFinding`: [data-model.md](../data-model.md).

## Conformance

Add valid examples (request, batch with source findings, summary) and invalid ones (absolute path, raw-value property, unresolved without reference, unknown pattern field) under `src/contracts/examples/`, checked by both the TypeScript and C# suites.
