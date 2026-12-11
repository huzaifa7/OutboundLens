# ADR 0004: Application dependency attribution

- **Status:** Accepted
- **Date:** 2026-12-10
- **Feature:** F3, Application dependency attribution ([plan](../../specs/004-application-attribution/plan.md))

## Context

Features 1 and 2 list what a workspace refers to, but not which application refers to it. The graph the product is for has two kinds of node, applications and external dependencies, so the analyzer has to decide which projects are applications and which results are theirs, without building or running anything and without guessing.

## Decision

Protocol 1.3 adds five record types to the `scanWorkspace` stream: applications, projects needing review, dependencies, relationships and unassigned evidence ([contract](../../specs/004-application-attribution/contracts/analyzer-attribution-protocol.md)). The major version stays 1.

| Earlier decision                                                  | Change                                                                            | Reason                                                         |
| ----------------------------------------------------------------- | --------------------------------------------------------------------------------- | -------------------------------------------------------------- |
| Feature 0 graph schemas                                           | Rewritten; evidence is referred to by finding id                                  | Never used; no desktop type; they would copy every finding     |
| The panel lists configuration findings and source references      | Replaced by the application view                                                  | Clarified requirement (FR-018)                                 |
| Unresolved references group across the workspace (F2 FR-017)      | Separate per application                                                          | The same name can hold a different value in each (FR-017a)     |
| Destination comparison lives in `Source`                          | Moves to `Configuration/Masking`                                                  | Configuration findings now need it                             |
| Test projects are recognised from their own project file (F1, F2) | Unconditional test packages in shared files, and the legacy test type, also count | Such projects would otherwise appear as applications (FR-003a) |

Related choices:

- **A new library, `OutboundLens.Analyzer.Attribution`.** It runs after both scans, over the findings they produced, and does not use Roslyn.
- **Read, never evaluate.** Project and shared build files are read as XML with DTDs prohibited. A setting under a condition or built from a variable is treated as unknown, and the project is listed for review where that matters.
- **An ordered rule table.** The first matching row classifies a project ([rules](../../specs/004-application-attribution/contracts/attribution-rules.md)). Names of projects and folders are never used.
- **Wildcards match the scan's file list,** never the disk, so a project cannot reach a file the scan would not read.
- **Only source passes through a library.** A library's code runs in the applications that reference it; its configuration files are not used by them.
- **Limits on hostile input.** A scan reports at most 100,000 relationships, and a project file nested more than 64 levels is treated as unreadable.

## Consequences

- `scanConfiguration` is unchanged and reports no applications.
- A relationship is static evidence. The view says it does not show that a call happens.
- Some projects a build would resolve are listed for review instead.
- Feature 5 can draw the graph from these records without further analysis.
