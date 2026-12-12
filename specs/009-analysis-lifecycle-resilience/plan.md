# Implementation Plan: Analysis Lifecycle, Refresh and Resilience

**Branch**: `009-analysis-lifecycle-resilience` | **Date**: 2026-12-12 | **Spec**: [spec.md](spec.md)

**Input**: Feature specification from `/specs/009-analysis-lifecycle-resilience/spec.md`

## Summary

Scanning with progress, cancellation, partial results, an "earlier results" label, a 30 s stall limit and a 10 minute limit already exists. This feature adds what the spec still needs and proves the rest:

- **When the results were produced**, and a **"may be out of date" notice** after the workspace changes. The host watches only the files the scan reads, holds one flag, and tells the Webview. It never starts a scan by itself (manual refresh with a notice, spec clarifications).
- **Analysis stops when the extension does**, so closing the window leaves no analyzer running.
- **Tests that prove the lifecycle**: cancellation at the start, the middle and just before the end; the editor staying responsive during a large scan; a file deleted, moved or malformed; the analyzer dying; a stalled scan; a retry after each failure; and the evidence-file-gone message.
- **Documentation** of the refresh policy.

The analyzer and the scan protocol between it and the extension do not change (spec FR-023). The extension and Webview protocol gains two optional fields (1.8).

## Technical Context

**Language/Version**: TypeScript 5 (extension host and Webview); C# / .NET 10 (one version constant and tests)

**Primary Dependencies**: Existing only: VS Code API (`createFileSystemWatcher`, `onDidChangeWorkspaceFolders`), React 19. No new dependencies

**Storage**: None. The age and the out-of-date flag are held in the host's memory with the results and are lost with them

**Testing**: Vitest (extension and Webview units), VS Code integration and end-to-end tests, xUnit (analyzer unit and integration), `scripts/measure-graph.ts` is not needed

**Target Platform**: VS Code on Windows, macOS and Linux

**Project Type**: VS Code extension with a local .NET analyzer and a Webview

**Performance Goals**: The editor never waits more than 200 ms during a scan (SC-003); cancel ends the analyzer within 3 s (SC-004); the notice appears within 5 s of a change (SC-007)

**Constraints**: Local only; no scan the developer did not ask for; paths from watcher events are never logged or sent to the Webview; no secret in any diagnostic

**Scale/Scope**: The largest fixture used for timing in earlier features, and a generated repository large enough to make a scan last several seconds

## Constitution Check

| Principle | Check | Before research | After design |
|---|---|---|---|
| I — Product integrity | Nothing about the graph changes. Age and notice describe the results | Pass | Pass |
| II — Evidence-based | Partial results and diagnostics are kept and labelled; results are never altered by a notice | Pass | Pass |
| III — Local-first, security | Watcher events carry paths that stay in the host: the Webview receives one boolean and one time. Nothing is sent anywhere. Diagnostics stay masked (research R6) | Pass | Pass |
| IV — Architecture | Analysis stays out of process; the host only watches and flags. Protocol versioned (1.8), analyzer protocol unchanged. Recorded in ADR 0009 | Pass | Pass |
| V — Test-first | Every part below is written test-first (FR-022) | Pass | Pass |
| VI — Quality | No new dependencies; responsiveness, cancel time and accessibility are measured | Pass | Pass |
| VII — Governance | Scope limited to Feature 8 | Pass | Pass |

No exceptions.

## Design

### Extension host

- `scan/change-filter.ts` (new, pure): says whether a changed path is one the scan would read, by the rules in [research R3](research.md#r3--which-changes-count): file kinds, the excluded folder names the analyzer uses, and generated-file names.
- `scan/workspace-changes.ts` (new): creates one watcher per workspace folder for those file kinds, listens for added and removed folders, runs events through the filter, and calls `scan.markOutOfDate()`. Holds no paths beyond the call, logs none.
- `scan/scan-controller.ts`: holds `resultsAt` and `outOfDate` with the results; sets the time when results are produced or replaced; marks out of date on a relevant change (and after a scan that saw one while running); clears the mark when a finished scan replaces the results; republishes the status when only the mark changes; handles the last folder being removed as it does when asked to scan with none.
- `extension.ts`: starts the watching, and cancels a running scan when the extension is turned off or the window closes.

### Webview

- `results/scan-state.ts`: sentences for the time and the notice; the earlier-results label gains its time.
- `App.tsx`: shows the time line and the notice next to the scan controls, with the notice announced politely once per change.

### Contracts

Protocol 1.8, [scan status](contracts/scan-status.md): two optional fields on the existing scan status message: `resultsAt` and `outOfDate`. The analyzer's version constant follows.

### Tests that prove the lifecycle (FR-022)

| Behaviour | Where |
|---|---|
| Cancel at start, middle, just before the end; process gone within 3 s | extension integration, real analyzer |
| The editor answers within 200 ms during a large scan | extension integration |
| A file deleted or moved after discovery, malformed and unsupported input, partial failure | analyzer unit and integration |
| The analyzer exiting, not starting, stalling, overrunning | extension unit (largely present; gaps filled) |
| Retry after failed, cancelled, stalled | extension unit and integration |
| Evidence file gone → told, with a refresh offered | extension unit (present; wording and refresh checked) |
| Notice after a relevant change, none for build output; one notice for many changes; none starting a scan | extension unit, integration |
| Age, notice, earlier-with-time, no-results-because-failed | Webview unit |
| No canary in any diagnostic, status, notice or log | extension end-to-end |

## Project Structure

### Documentation (this feature)

```text
specs/009-analysis-lifecycle-resilience/
├── spec.md
├── plan.md
├── research.md
├── data-model.md
├── quickstart.md
├── contracts/
│   ├── scan-status.md
│   └── refresh-notice.md
├── checklists/requirements.md
└── tasks.md             # /speckit-tasks
```

### Source Code (repository root)

```text
src/contracts/schemas/webview-message.schema.json   # 1.8: resultsAt, outOfDate on the scan status
src/contracts/examples/                             # valid and invalid examples
src/extension/src/scan/change-filter.ts             # new
src/extension/src/scan/workspace-changes.ts         # new
src/extension/src/scan/scan-controller.ts           # age, mark, folder changes
src/extension/src/extension.ts                      # watching, cancel on shutdown
src/extension/src/test-api.ts                       # analyzer process id, for the cancel test
src/webview/src/results/scan-state.ts               # time and notice text
src/webview/src/App.tsx                             # shows them
src/analyzer/.../Protocol/ProtocolVersions.cs       # 1.8
tests/extension-unit/  tests/extension-integration/  tests/extension-e2e/
tests/webview-unit/  tests/analyzer-unit/  tests/analyzer-integration/
docs/analysis-lifecycle.md                          # new, user guide with the refresh policy
docs/adr/0009-analysis-lifecycle.md                 # new
README.md  docs/dependency-graph.md                 # link the guide
```

**Structure Decision**: The existing layout. Change watching belongs with the scan state in the host, which already owns the results and their fingerprints.

## Order of work

1. Contracts (protocol 1.8).
2. User Story 1: age, mark and notice, end to end (filter, watcher, controller, Webview).
3. User Story 3: cancel on shutdown, and the cancel tests against the real analyzer.
4. User Story 4: the responsiveness test.
5. User Story 5: the file and failure tests, and the evidence-gone check.
6. User Story 2: the refresh policy text, retry tests, and the user guide.
7. Real VS Code check, ADR, documentation, checks.

## Risks

| Risk | Response |
|---|---|
| A watcher on a large workspace is costly | One watcher per folder on a glob of file kinds only, not `**/*`; events coalesce into one flag (R3). Measured in real VS Code |
| The notice fires for build output | The filter drops the analyzer's own excluded folder names; a test reads the analyzer's list so the two cannot drift (R3) |
| A file changes during a scan, so new results are already stale | Changes seen while a scan runs mark the finished results out of date (R4) |
| Generated files are detected by content, not name | Only the names the analyzer uses are skipped; a change to other generated code may give a harmless "may be out of date" (R3) |
| "No process left" is hard to prove across platforms | The test checks the analyzer's process id is gone with a signal-0 probe, not a process listing (R5) |
| Event-loop timing is noisy on a busy machine | The limit is measured as the worst gap over the whole scan, repeated, and compared with a baseline sample taken before the scan (R5) |

## Complexity Tracking

No violations.
