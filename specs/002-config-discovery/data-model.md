# Data Model: Configuration Discovery

All records live in memory only. Schemas in `src/contracts/schemas` are canonical once written.

## ConfigurationFinding

One recognised external value, or one unresolved reference.

| Field | Type | Rules |
|---|---|---|
| id | string | Stable across scans of unchanged input: hash of folder index, path, key path, line, column and endpoint index. Never derived from the raw value |
| status | `confirmed` \| `inferred` \| `unresolved` | Existing `confidence` schema |
| kind | `web_address` \| `connection_string` \| `service_uri` \| `host_port` \| `broker_address` \| `storage_endpoint` \| `unknown` | `unknown` only when unresolved or when the whole value is masked |
| label | string, 1–200 | Only the parts listed in rules §6; for unresolved or fully masked values, the masked key name. Truncated after masking |
| maskedValue | string, ≤1024 | Always masked output; never raw. Truncated after masking |
| location | SourceLocation | Relative path; line and column where known |
| workspaceFolder | integer ≥0 | Index into the request's folders |
| configKeyPath | string, 1–512 | JSON: `A:B:0:C`. XML: `connectionStrings/OrdersDb`, `appSettings/Key`. Masked per rules §6; longer paths are truncated |
| environmentVariant | string, optional | From the file name, e.g. `Production` |
| isLocal | boolean | Loopback or local-machine destination |
| isGitIgnored | boolean | False when status cannot be determined |
| references | array of {type, name?}, optional | type: `environment_variable` \| `placeholder` \| `secret_store`. `name` ≤64, omitted when rules §5 says so. Array required and non-empty when unresolved |

**Rules**

- `unresolved` ⇔ the destination is a reference (FR-012).
- A literal destination with referenced parts is `confirmed` or `inferred` and lists the references.
- `inferred` only for a `web_address` under a key outside the endpoint key pattern (FR-008a), or a fully masked value of kind `unknown` (rules §6).
- One value holding several endpoints produces one finding per endpoint.

## ScanProgress

| Field | Type |
|---|---|
| directoriesVisited | integer |
| filesAnalysed | integer |
| findingsSoFar | integer |

## ScanSummary

| Field | Type | Rules |
|---|---|---|
| state | `complete` \| `partial` | `partial` if any file was skipped or failed, or the finding limit was reached |
| configFilesFound | integer | 0 drives the "no configuration files found" state |
| filesAnalysed / filesSkipped / filesFailed | integer | |
| findingCount / diagnosticCount | integer | Must match what was streamed, otherwise the host treats the output as malformed |
| durationMs | integer | |

## Diagnostic (existing schema, one field added)

| Field | Type | Rules |
|---|---|---|
| code | string | One of the codes below |
| severity | `error` \| `warning` \| `info` | As listed below |
| workspaceFolder | integer ≥0, optional | New. Set on every diagnostic about a file or directory, so it can be told apart in a multi-folder workspace |

| Code | Severity | When |
|---|---|---|
| `scan.file_malformed` | warning | JSON or XML does not parse |
| `scan.file_unreadable` | warning | Permissions, lock or unsupported encoding |
| `scan.file_too_large` | warning | Over 5 MB |
| `scan.file_too_deep` | warning | Nesting over 64 |
| `scan.xml_dtd_rejected` | warning | Document type declaration present |
| `scan.folder_unreadable` | warning | A directory cannot be listed |
| `scan.result_limit_reached` | warning | 10,000 findings reached; the scan stops |

Messages are fixed text plus position. They never include file content or parser exception text. Logs record diagnostic codes only, never paths or key paths (FR-016a).

## ScanState (extension host)

```text
idle ──start──▶ running ──final response──▶ complete | partial
                   ├──user cancels──▶ cancelled
                   └──analyzer error or timeout──▶ failed
complete | partial | cancelled | failed ──start──▶ running
idle ──start with no folder open──▶ no_workspace ──start with a folder──▶ running
```

- Only one scan runs at a time; starting while running shows the running scan.
- Findings received before `cancelled` or `failed` are kept and shown with that state.
- A new scan clears the previous result.
