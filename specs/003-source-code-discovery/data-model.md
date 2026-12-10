# Data Model: Production Source-Code Discovery

All records are held in memory for the session. Text fields are masked output.

## SourceFinding (one occurrence)

Schema `source-finding.schema.json`. Created only by the source finding factory.

| Field | Type | Rules |
|---|---|---|
| id | 32 hex | Hash of folder, path, line, column, pattern id and endpoint index. Never of a value |
| groupKey | 32 hex | See research R8 |
| status | `confirmed` \| `inferred` \| `unresolved` | FR-013 |
| category | `http-api` \| `database` \| `messaging` \| `cache` \| `storage` \| `other` | Existing `category.schema.json`; `other` is shown as "Unknown" |
| literalType | the Feature 1 kinds, or `none` | `none` exactly when `status` is `unresolved`, including when only the host is variable |
| label | 1–200 chars | Feature 1 label rules; for unresolved, the reference name or the API |
| maskedValue | ≤1024 chars | Empty when `literalType` is `none`, so no partial address is shown for an unresolved finding |
| patternId | catalogue id, e.g. `http.baseAddress`, `literal.named` | [rules](contracts/source-discovery-rules.md) §3 |
| api | 1–200 chars | Fixed text from the catalogue, e.g. `HttpClient.BaseAddress`. Never source text. For `literal.named`, "Named value" |
| location | SourceLocation | Where the destination is used; line and column required |
| declaredAt | SourceLocation, optional | Where the literal is written, if elsewhere |
| workspaceFolder | integer ≥0 | |
| containingType | optional, ≤512 | Only when the occurrence is inside a type declaration |
| containingMember | optional, ≤512 | Only when inside a named method, constructor, property or local function. Omitted for top-level statements |
| isLocal | boolean | |
| isGitIgnored | boolean | |
| reference | optional `{type, name?}` | `configuration_key`, `environment_variable` or `expression`. `name` follows Feature 1 FR-012a. Required when `unresolved` |

Type and member names are masked with the key-path rule before being returned.

## SourceReferenceGroup (view only)

Built in the Webview from findings with the same `groupKey` and folder-independent order.

| Field | From |
|---|---|
| category, status, literalType, label, maskedValue | The first occurrence |
| occurrences | All findings with the key, in stream order |

Order: groups by their first occurrence; occurrences by folder, path, line, column.

## ScanSummary (extended)

Adds optional `sourceFilesFound` (non-negative integer; present for `scanWorkspace`). `filesAnalysed`, `filesSkipped`, `filesFailed` and `findingCount` cover both configuration and source.

## Analyzer-internal (never serialised)

| Record | Content |
|---|---|
| ProjectModel | Project folder, files, imported namespaces, referenced projects, is-test |
| CatalogEntry | Pattern id, category, type names, namespaces, member shape, which argument is the destination, recognition key, whether non-literal use is reported |
| Candidate | Catalogue entry, destination expression, resolved raw text or reference, established flag, positions |

## Diagnostics

Reuses the Feature 1 codes: `file_unreadable`, `file_too_large`, `file_too_deep`, `folder_unreadable`, `result_limit_reached`. Adds `source_syntax_errors` (warning, first error position, no compiler message text; the file is still analysed and the scan is `partial`).

## File outcomes

`excluded` (not counted) → or `analysed` / `skipped` (too large, too deep) / `failed` (unreadable). A file with syntax errors counts as `analysed` and raises a diagnostic.
