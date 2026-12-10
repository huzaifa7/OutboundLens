# Data Model: Application Dependency Attribution

All records are held in memory for the session. Paths are relative to their workspace folder, with forward slashes.

## Application

Schema `application.schema.json`.

| Field | Type | Rules |
|---|---|---|
| id | 32 hex | Hash of workspace folder and project path |
| name | 1–200 chars | Project file name without extension |
| kind | `web` \| `azure-functions` \| `worker` \| `desktop` \| `console` | [rules](contracts/attribution-rules.md) §2 |
| workspaceFolder | integer ≥0 | |
| projectPath | WorkspacePath | |
| rule | rule id, e.g. `app.web_sdk` | Which rule decided it. The Webview maps it to fixed text |

## ReviewProject

Schema `review-project.schema.json`.

| Field | Type | Rules |
|---|---|---|
| id, name, workspaceFolder, projectPath | as Application | |
| reason | `unreadable` \| `conditional_output_type` \| `conditional_tool_setting` \| `conditional_functions_setting` \| `sdk_conflicts_with_output` \| `legacy_web_project` \| `output_type_not_read` \| `unknown_project_type` | One for each needs-review rule |

## ExternalDependency

Schema `external-dependency.schema.json`.

| Field | Type | Rules |
|---|---|---|
| id | 32 hex | research R5 |
| origin | `configuration` \| `source` | |
| category | existing `category.schema.json` | `other` for configuration until Feature 4 |
| unresolved | boolean | |

Label, masked value, literal type and status come from the dependency's first finding in stream order, so nothing masked is copied. Tags and environment are shown with each piece of evidence.

## Attribution (an application's relationship to a dependency)

Schema `attribution.schema.json`.

| Field | Type | Rules |
|---|---|---|
| applicationId | 32 hex | An Application already sent |
| dependencyId | 32 hex | An ExternalDependency already sent |
| via | `own` \| `included` \| `library` | FR-015 |
| library | 1–200 chars | Library project name. Required exactly when `via` is `library` |
| findingIds | 1–100 ids | Findings already sent |

`via`, together with each finding's status, is the confidence of the relationship (spec FR-015); there is no score.

One relationship is every record with the same application and dependency. A record is split by `via`, by library, and every 100 findings.

An unresolved dependency appears in records of one application only.

## Unassigned

Schema `unassigned.schema.json`.

| Field | Type | Rules |
|---|---|---|
| dependencyId | 32 hex | |
| status | `shared` \| `unattributed` | |
| reason | `no_owning_project` \| `several_projects_in_folder` \| `library_not_referenced` \| `library_shared` \| `library_configuration` \| `project_needs_review` \| `tooling_project` \| `attribution_limit` | `library_shared` exactly when `status` is `shared` |
| project | optional, 1–200 chars | The project concerned, when there is one |
| findingIds | 1–100 ids | |

## Invariants (tested)

- Every finding id of a completed scan is in at least one Attribution record or in exactly one Unassigned record, never both.
- No record refers to an application, dependency or finding that has not been sent.
- No record connects two applications, two projects or anything about classes or methods.

## ScanSummary (extended)

Adds optional `applicationCount` (non-negative integer; present for `scanWorkspace`).

## Analyzer-internal (never serialised)

| Record | Content |
|---|---|
| ProjectFacts | Path, SDKs, imports, output type and whether it is certain, relevant properties and packages, certain project references, include patterns |
| Classification | `application(kind)` \| `library` \| `test` \| `tooling` \| `needs_review(reason)`, with rule id |
| Ownership | For one file: the owning project, if exactly one, and the projects that include it |

## Diagnostics

Adds `scan.project_unreadable` (warning, scan partial), `scan.project_reference_missing` (warning) and `scan.attribution_limit_reached` (warning, scan partial). Messages are fixed text.
