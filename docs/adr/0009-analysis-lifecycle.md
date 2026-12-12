# ADR 0009: Analysis lifecycle, refresh and resilience

- **Status:** Accepted
- **Date:** 2026-12-12
- **Feature:** F8, Analysis lifecycle, refresh and resilience ([plan](../../specs/009-analysis-lifecycle-resilience/plan.md))

## Context

Feature 8 makes the results honest about their age, lets a developer stop a scan cleanly, keeps the editor responsive while one runs, and makes a scan end with a stated outcome when files change underneath it ([research](../../specs/009-analysis-lifecycle-resilience/research.md)).

## Decision

**Refresh stays manual, with a notice.** The extension watches the workspace and, when a file the scan reads changes, marks the held results "may be out of date" and says so. It never starts a scan on its own. Results from before the change stay on screen until the developer scans again.

**The age and the mark live in the host**, next to the results they describe. `resultsAt` (the time the held results were produced, to the second) and `outOfDate` travel on the existing scan status. A panel that is closed and opened again shows the same time and notice, because both come from the host.

**Protocol 1.8** adds two optional fields to the scan status: `resultsAt` (an ISO 8601 UTC string, checked by pattern) and `outOfDate` (only ever `true`). The analyzer protocol is otherwise unchanged, and the major version stays 1.

**The change filter mirrors the analyzer's own choices** (`change-filter.ts`): the same excluded directories, the same generated-file suffixes, and the same kinds of file (settings, `.config`, C# source, project files). A drift test reads `WorkspaceWalker.cs` and `SourceSelection.cs` and fails if either list moves, so the notice cannot quietly disagree with what a scan reads.

**Git-ignored files count.** The scan reads them, so a change to one makes the results stale. Only the places the scan leaves out are quiet: build output, vendor and tool folders.

**Deleted and moved folders are caught by a second watcher.** The editor's file watcher does not report a deleted or moved folder for a file glob. A removals watcher (all paths, deletes only) fills the gap, and a removal counts only if the path is inside a workspace folder, not under an excluded directory, and the held results point at it (`resultsUse`, a path index built from finding locations, `declaredAt` and project paths). An unrelated folder removal therefore gives no notice.

**A change during a scan is not lost.** The mark is remembered while the scan runs and applied when it ends, so the finished results are marked even though they began before the change. A cancelled or failed scan keeps whatever was found and dates it.

**Cancel is prompt and leaves nothing behind.** The extension registers a disposal that cancels the scan, so turning the extension off or closing the window ends the analyzer process. Cancelling stops it within seconds on the large fixture ([figures](../../specs/009-analysis-lifecycle-resilience/evidence/performance.md)).

**Events are coalesced.** Changes are gathered for 1,000 ms into one mark, so a branch switch that touches thousands of files costs one update.

### Reading of Constitution III for the watched paths

Principle III keeps secrets read from the repository out of logs, telemetry, Webview state and persisted state. A watched path is not a secret value, but it can name a customer or a project. The watcher therefore keeps no paths: it tests each event and discards it, logs none, and sends the Webview only a time and a flag. The notice names no file.

### Known limits

- Source selection also skips test directories, which the filter does not mirror, so a change under a test directory can give a notice that a scan would not change. This is harmless and errs towards telling the developer.
- A change in a header comment or in a configuration XML that holds no setting is not told apart from one that does.

## Consequences

- No new dependency, no network use, and no change to the content security policy.
- Idle cost is one content watcher and one removals watcher per workspace folder. The event loop was held up by at most 29 ms during a scan of the large fixture, against a limit of 200 ms.
- Results are not refreshed by themselves. A future automatic refresh would reuse the same mark and filter, and needs its own decision about cost and surprise.
