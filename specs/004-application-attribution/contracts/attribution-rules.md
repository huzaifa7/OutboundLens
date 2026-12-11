# Contract: Classification and Attribution Rules

These rules are authoritative. Each rule has at least one test that it applies and one that it does not.

## 1. Reading a project

- Inputs: the `.csproj`; the properties and `PackageReference` items of the nearest `Directory.Build.props`; the `GlobalPackageReference` items of the nearest `Directory.Packages.props`. The project's own value wins over an inherited one.
- Only the nearest file of each name is read. Imports are not followed, and `ProjectReference` items in shared files are ignored.
- The nearest `Directory.Build.targets` is read only to see whether it sets `OutputType` (rule 16a).
- Limitation: an `OutputType` set in a file that `Directory.Build.props` imports is not seen. Such a project is not flagged, because flagging every chained settings file would put many ordinary libraries under review.
- A package from a shared file counts only when it is not uncertain.
- Names are compared without regard to case.
- *Uncertain*: the element or its group has a `Condition`, or the value contains `$(`.
- SDK: the `Sdk` attribute (split on `;`, version after `/` ignored) or `<Sdk Name="…">`.

## 2. Classification, first match wins

This table is complete: every project matches exactly one row. Projects in the legacy format (no SDK) go through the same rows.

| # | Rule id | Condition | Result |
|---|---|---|---|
| 1 | `review.unreadable` | Not readable as XML, has a DTD, over 5 MB, or nested more than 64 levels deep | needs review |
| 2 | `test` | The Feature 1 test-project rule, also counting its packages from the shared files in §1, or `ProjectTypeGuids` containing `{3AC096D0-A1C2-E12C-1390-A8335801FDAB}` | test |
| 3 | `tool.compiler` | `IsRoslynComponent` is true | tooling |
| 4 | `tool.packaged` | `PackAsTool` is true | tooling |
| 5 | `tool.orchestration` | Orchestration host signal (research R10) | tooling |
| 6 | `tool.automation` | References a benchmarking or build-automation package (research R10), by exact name | tooling |
| 6a | `review.tool_setting` | `IsRoslynComponent`, `PackAsTool` or `IsAspireHost` is uncertain | needs review |
| 7 | `review.output_type` | `OutputType` is uncertain | needs review |
| 7a | `review.functions_setting` | `AzureFunctionsVersion` is uncertain, and no other Azure Functions signal applies | needs review |
| 8 | `app.functions` | Azure Functions signal (research R10) | application: azure-functions |
| 9 | `review.sdk_conflict` | Web, Blazor WebAssembly or worker SDK with `OutputType` `Library` | needs review |
| 10 | `app.web_sdk` | `Microsoft.NET.Sdk.Web` or `Microsoft.NET.Sdk.BlazorWebAssembly` | application: web |
| 11 | `app.worker_sdk` | `Microsoft.NET.Sdk.Worker` | application: worker |
| 12 | `review.legacy_web` | No SDK, and `ProjectTypeGuids` contains `{349c5851-65df-11da-9384-00065b232349b}` | needs review |
| 13 | `app.windowed` | `OutputType` is `WinExe` | application: desktop |
| 14 | `app.desktop_ui` | `OutputType` is `Exe`, and `UseWPF`, `UseWindowsForms` or `UseMaui` is true and not uncertain | application: desktop |
| 15 | `app.exe` | `OutputType` is `Exe` | application: console |
| 16 | `library.declared` | `OutputType` is `Library` | library |
| 16a | `review.output_not_read` | No `OutputType`, and the project has an `Import`, or the nearest `Directory.Build.targets` sets `OutputType` | needs review |
| 17 | `library.default` | No `OutputType`, and the SDK is `Microsoft.NET.Sdk` or `Microsoft.NET.Sdk.Razor`, or there is no SDK | library |
| 18 | `review.unknown` | Anything else | needs review |

## 3. Project references

A `ProjectReference` is evidence unless it is uncertain, has `ReferenceOutputAssembly` false, or has `OutputItemType` `Analyzer`. These are the only exceptions. `PackageReference` and `Reference` items never connect projects, even when they name a library in the workspace. A reference to a file that is not a project in the workspace is reported (`scan.project_reference_missing`) and ignored.

## 4. File ownership

1. **Own**: walk up from the file's folder to the first folder holding a `.csproj`, `.fsproj` or `.vbproj`. If it holds exactly one such file and it is a `.csproj`, that project owns the file. Otherwise no project owns it; do not look higher. `Compile Remove` and similar are ignored.
2. **Included**: a project also gets any file its `Compile`, `Content` or `None` `Include` names, literally or with `*`, `?` or `**`. Wildcards are matched against the files the scan found, never by searching the disk, and the item's `Exclude` is applied the same way. Uncertain items, items containing `$(` or `@(`, and paths outside every workspace folder are ignored.
3. Test projects own and include nothing.

## 5. Attribution of one finding

Collect the applications:

| The file is | Applications |
|---|---|
| owned by an application | that application, via `own` |
| included by an application | that application, via `included` |
| a **source** file owned or included by a library | every application that reaches the library through evidence references passing only through libraries, via `library` |
| a **configuration** file of a library | none through references |

If the same application is reached more than once, keep one, preferring `own`, then `included`, then `library` (the library name that sorts first).

An application that includes a file gets its findings whatever kind of project owns it.

With at least one application the finding is attributed to all of them and nowhere else. With none it is unassigned, with the first reason that applies. These are the only reasons, apart from `attribution_limit`:

| Reason | When | Status |
|---|---|---|
| `several_projects_in_folder` | Rule 4.1 found several projects and none includes the file | unattributed |
| `no_owning_project` | No project owns or includes the file | unattributed |
| `project_needs_review` | The owner needs review; or there is no owner, no library includes the file, and a project that includes it needs review | unattributed |
| `tooling_project` | The owner is a tooling project; or there is no owner, no library includes the file, and a tooling project includes it | unattributed |
| `library_configuration` | A library's configuration file | unattributed |
| `library_shared` | A library that two or more non-test projects reference directly | shared |
| `library_not_referenced` | Any other library | unattributed |

## 6. Grouping into dependencies

- The identity is as in research R5.
- An unresolved finding's identity also includes its application, or, when unassigned, its owning project (the file itself when it has none).
- A configuration finding that names several references is identified by all their types and names, sorted. If any reference has no name, the finding stands alone.
- A dependency's label is that of its first finding. Tags and environment stay with each finding.

## 7. Order

Applications and review projects: by workspace folder, then project path (ordinal). Dependencies and records: by the position of their first finding in the stream. Reference cycles are followed once. The link limit (research R7) is applied in the order of the finding stream. A finding gets all its links or none: the first one whose links do not all fit, and every later finding that has applications, is unassigned with `attribution_limit`.
