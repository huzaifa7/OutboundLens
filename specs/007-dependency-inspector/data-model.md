# Data Model: Dependency Inspector and Source Navigation

Nothing new is discovered or stored on disk. These are views of the results the extension already holds.

## Inspection

What the inspector shows for one dependency. Derived in the Webview by `inspect(results, dependencyId)`; `undefined` if the results have no such dependency.

| Field | Type | Rules |
|---|---|---|
| `id` | string | The dependency's identifier |
| `name` | string | Label of its first finding not matched by setting name (as on the graph) |
| `category` | Category | |
| `product` | Product, optional | |
| `status` | `confirmed` \| `inferred` \| `unresolved` | The dependency's own status |
| `address` | string, optional | The masked value; absent when empty |
| `refersTo` | string[] | For an unresolved dependency: the names it refers to, in words; never a value |
| `owners` | Owner[] | In the order the results list applications; empty if no application has it |
| `unowned` | UnownedGroup[] | Evidence no application can be shown to have |
| `evidenceCount` | number | Distinct findings across `owners` and `unowned` |
| `incomplete` | boolean | The scan hit a limit that can drop evidence (research R9) |

## Owner

One application that has the dependency.

| Field | Type | Rules |
|---|---|---|
| `applicationId` | string | |
| `name` | string | |
| `detail` | string, optional | Project path, when another application has the same name |
| `link` | `own` \| `included` \| `library` \| `setting-name` | The most direct of its records, in that order. A record matched by setting name is `setting-name` whatever its `via` |
| `libraries` | string[] | Libraries any of its evidence comes through |
| `settings` | string[] | Setting names any of its evidence was matched by |
| `evidence` | EvidenceItem[] | At least one; ordered by folder, path, line, column |

## UnownedGroup

| Field | Type | Rules |
|---|---|---|
| `status` | `shared` \| `unattributed` | |
| `reason`, `project` | as in the results | One group per distinct status, reason and project |
| `evidence` | EvidenceItem[] | At least one |

## EvidenceItem

| Field | Type | Applies to | Rules |
|---|---|---|---|
| `findingId`, `workspaceFolder` | | both | What is sent to open it |
| `origin` | `configuration` \| `source` | both | |
| `folderName` | string, optional | both | Only with more than one workspace folder |
| `filePath` | string | both | |
| `line`, `column` | number, optional | both | Configuration may have neither |
| `status` | Confidence | both | Shown when not `confirmed` |
| `local`, `gitIgnored` | boolean | both | |
| `through` | string, optional | both | Library name, when this item reaches the owner through one |
| `matchedSetting` | string, optional | source | Setting name, when this item is here only because of it |
| `keyPath` | string | configuration | |
| `value` | string, optional | configuration | Masked; only when it differs from `address` |
| `environment` | string, optional | configuration | |
| `refersTo` | string[] | both | In words |
| `className` | string, optional | source | Absent means not known; never guessed |
| `methodName` | string, optional | source | Absent means not known |
| `api` | string | source | Fixed text from the analyzer's catalogue |
| `declaredAt` | { filePath, line, column }, optional | source | Has its own open action |

## OpenSourcePayload (message, protocol 1.6)

| Field | Type | Rules |
|---|---|---|
| `workspaceFolder`, `findingId`, `target` | as today | `findingId` may now name a configuration finding; `declaration` is valid only for a source finding that has one |
| `placement` | `same` \| `beside`, optional | Default `same` |
| `keepFocus` | boolean, optional | Default false |

## GraphViewPayload (protocol 1.6)

Adds `inspectorScroll`: number, optional, 0 to 1,000,000. Dropped when the selection changes.

## FileFingerprint (extension host only)

One per evidence file, held with the results that name it. Never logged, persisted or sent.

| Field | Type | Rules |
|---|---|---|
| key | workspace folder + file path | Includes files named only by `declaredAt` |
| `hash` | SHA-256 of the bytes, or absent | Absent if the file could not be read |
| `modifiedDuringScan` | boolean | Modification time later than the scan's start |

**Changed since the scan** = the open document has unsaved edits, or `modifiedDuringScan`, or `hash` is absent, or the file's bytes now hash differently.

## Selection and the inspector

| Selected node | Under the graph |
|---|---|
| None | Nothing |
| Application | The selection bar, as today |
| Dependency | The inspector; no selection bar |
