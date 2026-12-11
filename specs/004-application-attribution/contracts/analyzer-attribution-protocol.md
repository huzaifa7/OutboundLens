# Contract: Analyzer Protocol 1.3 — attribution

Extends [protocol 1.2](../../003-source-code-discovery/contracts/analyzer-workspace-scan-protocol.md). The request, transport, timeouts, cancellation and error codes are unchanged. The major version stays `1`. `health` and `scanConfiguration` return what they did before.

## Output of `scanWorkspace`

Findings and their diagnostics stream as before. After the last of them come batches carrying attribution, then the response.

```json
{"protocolVersion":"1.3","id":"…","batch":{"findings":[],"diagnostics":[],"applications":[Application]}}
{"protocolVersion":"1.3","id":"…","batch":{"findings":[],"diagnostics":[],"dependencies":[ExternalDependency]}}
{"protocolVersion":"1.3","id":"…","batch":{"findings":[],"diagnostics":[],"attributions":[Attribution],"unassigned":[Unassigned]}}
{"protocolVersion":"1.3","id":"…","result":{"state":"complete","applicationCount":3,"configFilesFound":3,"sourceFilesFound":212,"filesAnalysed":215,"filesSkipped":0,"filesFailed":0,"findingCount":47,"diagnosticCount":0,"durationMs":4300}}
```

| Rule | |
|---|---|
| New batch arrays | `applications`, `reviewProjects`, `dependencies`, `attributions`, `unassigned`; all optional, at most 100 each; lines stay under 1 MiB |
| Order | All findings first. Then applications and review projects, then dependencies, then attributions and unassigned |
| References | A record refers only to things already sent. The host treats anything else, or an `applicationCount` that does not match, as `analyzer.malformed_output` |
| Counts | `findingCount` still counts findings only |
| Progress | At least every 500 ms, including while project files are read |
| Cancel | As before. A cancelled scan may have sent findings and no attribution |

Records: [data-model.md](../data-model.md).

## Conformance

Add valid examples (one of each record, a batch, the summary) and invalid ones (absolute project path, unknown kind, `library` without a name, `shared` with another reason, 101 finding ids) under `src/contracts/examples/`, checked by both the TypeScript and C# suites. Replace the Feature 0 examples for the rewritten schemas.
