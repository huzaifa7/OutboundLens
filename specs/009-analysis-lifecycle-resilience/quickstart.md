# Quickstart: Analysis Lifecycle, Refresh and Resilience

How to see the feature work. See [plan.md](plan.md) and [spec.md](spec.md).

## Automated

```text
npm run check
npm test
```

`npm test` runs the lifecycle tests: cancellation at three points against the real analyzer, the editor staying responsive during a large scan, the notice rules, the file and failure cases, and the canary check.

## By hand, in real VS Code

Open a repository with a few projects (for example `tests/fixtures/classification`).

| # | Try | Expect |
|---|---|---|
| 1 | Scan the workspace | Progress, then "Results from a scan at …" with the time |
| 2 | Edit and save an `appsettings.json` | Within 5 s: "The workspace has changed since this scan, so these results may be out of date…". No scan starts. The graph is unchanged |
| 3 | Save a file under `bin` or `obj` | Nothing changes |
| 4 | Switch branch (many files change at once) | One notice, not many; no scan |
| 5 | Scan again | The notice goes and the time is new |
| 6 | Make a scan fail (set the analyzer path to nothing) with results showing | The earlier results stay, labelled "from an earlier scan, from …", and the failure and its reason are stated |
| 7 | Cancel a scan while results from before are showing | The earlier results stay, labelled as earlier |
| 8 | Cancel a first scan | What was found is shown and said to be incomplete |
| 9 | Fix the cause and scan again | A new scan runs and succeeds |
| 10 | Start a scan, ask for another | No second scan; the status stays accurate |
| 11 | Keep typing in another file during a scan of a large repository | The editor stays responsive |
| 12 | Cancel a scan, then look for the analyzer in the task manager | It is gone within 3 s |
| 13 | Close the window during a scan | No analyzer process remains |
| 14 | Delete a file the inspector shows evidence from, then open the evidence | "This file is no longer available. Scan the workspace again." with a way to scan |
| 15 | Add a folder to the workspace | The notice appears; the results stay |
| 16 | Remove a folder that has results | The notice appears; the results stay until a scan finishes |
| 17 | Close the panel and reopen it | The same time and the same notice |
| 18 | Use the keyboard and a screen reader; light, dark and high-contrast themes | The time, notice and states are named, announced once and readable |
| 19 | Read `docs/analysis-lifecycle.md` | It says when a scan happens and how to refresh |

Record the results, the machine, and the timing figures in `evidence/validation.md`.
