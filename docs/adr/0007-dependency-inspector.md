# ADR 0007: Dependency inspector and source navigation

- **Status:** Accepted
- **Date:** 2026-12-11
- **Feature:** F6, Dependency inspector and source navigation ([plan](../../specs/007-dependency-inspector/plan.md))

## Context

Feature 6 shows all the evidence for a selected dependency and opens it in the editor. A line number is only right while the file is what the scan read, so the developer has to be told when it is not ([research](../../specs/007-dependency-inspector/research.md)). Until now the extension host never read repository files itself.

## Decision

**The inspector is derived in the Webview** from the results it already has. The analyzer and its protocol are unchanged, and nothing new is discovered or stored.

**The extension host reads evidence files to tell whether they changed.** As results arrive it takes a SHA-256 of each file that evidence names, at most eight at a time, and notes whether the file was written after the scan started. When evidence is opened it hashes the file again. Fingerprints are held in memory with the results they belong to; they are never logged, stored or sent to the Webview. File contents are not kept.

- Comparing contents means that saving without changing, or switching branch and back, gives no false warning.
- Having the analyzer send a hash of exactly what it read would close the remaining gap, a file rewritten during the scan, but changes the analyzer and its protocol for a rare case. Such a file is reported as changed.

**The warning is given every time.** VS Code does not tell an extension when a notification slides off screen, and it replaces an identical one rather than stacking it.

**A file is opened only if it is really inside the workspace.** The Webview still names a finding, never a path. The host now also follows links in the path and refuses one that leads outside the folder.

**Protocol 1.6** adds to the request to open a file where to put it and whether to move the keyboard there, and adds the inspector's scroll position to the remembered view ([contract](../../specs/007-dependency-inspector/contracts/source-navigation.md)). All are optional. The major version stays 1.

## Consequences

- A scan reads each evidence file a second time. On the largest test fixture the difference is too small to measure ([figures](../../specs/007-dependency-inspector/evidence/performance.md)).
- The host now reads repository contents, so anything added to it must keep them out of logs, messages and disk.
- No new dependency and no change to the content security policy.
