# Performance evidence: Feature 8

Written for: the maintainer, to check SC-003 and SC-004 against measured figures.

**Machine:** 13th Gen Intel Core i7-13620H, 16 GB, Windows 11; VS Code 1.150.0 test host; .NET SDK 10.0.404.
**Workspace:** the generated lifecycle fixture, 50 projects × 25 C# files plus a project file and settings file each (about 1,350 files), made by `tests/fixtures/lifecycle/generate.mjs`.
**Run:** `vscode-test --label extension-lifecycle`, 12 tests passing, with `OUTBOUNDLENS_LIFECYCLE_FIGURES` set so the figures are written.

## SC-003 and FR-027: the editor stays responsive

The editor's event-loop gap is the longest wait, beyond a baseline taken just before, for a timer to fire.

| Case | Result | Limit |
|------|--------|-------|
| Idle baseline gap | 27.7 ms | none |
| Longest gap during a scan | 28.8 ms | 200 ms |
| Test: a scan with thousands of files changing at once (a branch switch) | passed | 200 ms |

The figures are in `.vscode-test/responsiveness-figures.json`. Beyond the baseline the scan added about 1 ms.

## SC-004: cancel stops the analysis and leaves no process

A full scan took 4,205 ms in this run (earlier runs on a cold disk took up to about 25 s). Times are from the cancel request until the analyzer process was gone.

| Cancel at | Time to stop | Limit |
|-----------|--------------|-------|
| Just after the start | 859 ms | 3,000 ms |
| In the middle | 572 ms | 3,000 ms |
| Just before the end | 577 ms | 3,000 ms |
| Extension turned off during a scan (FR-013) | 617 ms | 3,000 ms |

A scan started afterwards finished normally. The figures are in `.vscode-test/lifecycle-figures.json`.

## SC-007: the notice after a change

The lifecycle tests assert that the notice appears within 5 s of a change to a settings file, and that no scan starts. They passed. Quiet cases (build output and vendor folders) gave no mark.

## Not measured here

`measure-graph.ts` is for the graph and was not used. Contrast and keyboard checks are in `validation.md`.
