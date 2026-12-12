# Validation: Feature 8

Written for: the maintainer, to see what was checked by hand in real VS Code and what rests on automated tests.

**How:** VS Code 1.150.0 started with the extension under development and driven through its debugging port, once per theme, on a copy of `tests/fixtures/config-discovery`. Each run scanned, then appended a blank line to `appsettings.Secrets.json`, then read computed styles from the panel. Contrast is computed from those styles with the WCAG formula.

## By hand, in real VS Code (quickstart rows 1, 2, 17, 18)

| Row | Result |
|-----|--------|
| 1. Scan | Pass. "Results from a scan at 2:26 PM." appears after the scan, in all four themes. |
| 2. Edit a settings file | Pass. The notice appeared 1.3 to 1.6 s after the save in every theme, with no scan started. |
| 17. Close and reopen the panel | Pass. Same time and same notice, in all four themes. |
| 18. Keyboard, screen reader, themes | Pass for keyboard, contrast, announcement, 200% text. A screen reader was not run; see below. |

### Contrast (SC-008)

| Theme | Age text | Notice text | Notice border (60% of text colour on the page) |
|-------|----------|-------------|------------------------------------------------|
| Light Modern | 11.2 | 10.55 | 3.48 |
| Dark Modern | 6.08 | 8.82 | 4.58 |
| High Contrast | 9.96 | 21 | 7.37 |
| High Contrast Light | 5.47 | 13 | 4.03 |

The limits are 4.5 for text and 3 for borders. The border figures are worked out from the themes' stock foreground and background colours, because the browser reports the mixed border colour in a form the measuring code could not read.

### Keyboard, announcement, size

- The age line and notice are text, not controls, and are not tab stops. Tab reaches Check analyzer, Scan workspace, Graph, List, then the search box, in order, in each theme. Existing controls show a focus outline of 1 or 2 px.
- The live region changed once when the notice appeared, with the status and the notice together as one sentence (one mutation observed in every theme).
- At 200% text size the notice did not overflow and the page did not scroll sideways.
- **Not run:** a real screen reader, and a 320 px width. The 320 px width follows from the notice being a block of wrapping text with no fixed width; it was not measured.
- The focus outline ratios in the first tab stops read as 1 because the measuring code could not read the colour format; these are existing controls, not part of this feature.

## Rows 3 to 16, by hand in real VS Code

The same way: VS Code 1.150.0 driven through its debugging port, on copies of `tests/fixtures/config-discovery` and `classification` (small), the 1,350-file lifecycle workspace (large) and a two-folder workspace file. Analyzer processes were counted from the operating system's process list. Times from the process counter are upper bounds, because each count takes about a second.

| Row | Result | What was seen |
|-----|--------|---------------|
| 3. Save under `bin` and `obj` | Pass | Four files written (`.json`, `.cs`, `.g.cs`). After 4 s: no notice, no change to the live region, no scan. |
| 4. Many files at once | Pass | 400 C# files written in a burst. The notice appeared once (one change to the live region) about 3.8 to 4.3 s after the last write, and no scan started. |
| 5. Scan again | Pass | The notice went and the time moved on (2:34 PM to 2:36 PM). |
| 6. A scan that fails, with results showing | Pass | The analyzer was stopped mid-scan. The panel said "Scan failed. The OutboundLens analyzer stopped without a valid response. See the OutboundLens output channel for details. (exit code 1) Showing the results of an earlier scan, from 3:01 PM." All 1,400 nodes stayed. Making the failure by changing the analyzer setting did not work, because the setting is not read from the workspace. |
| 7. Cancel with earlier results | Pass | "Scan cancelled. Showing the results of an earlier scan, from 2:42 PM." 1,400 nodes before and after. |
| 8. Cancel a first scan | Pass | "Scan cancelled: 0 applications, 0 dependencies, 0 shared or unattributed, 100 results not yet organised found before it stopped." |
| 9. Scan again after a failure or cancel | Pass | "Scan complete: 50 applications, 1350 dependencies, 0 shared or unattributed." with a new time. |
| 10. A second request during a scan | Pass | Pressing Scan workspace twice during a scan: one analyzer process, and the scan finished normally. |
| 11. Editor stays responsive | Pass | The editor window's own timer slipped by at most 69 to 89 ms over a scan of the large workspace (limit 200 ms). I did not type into another file by hand; the extension-host figure is in `performance.md`. |
| 12. Cancel, then look for the analyzer | Pass | One analyzer was running when Cancel was pressed, and none 0.7 to 0.8 s later. |
| 13. Close the window during a scan | Pass | One analyzer was running; none was left 0.96 s after the window was told to close. |
| 14. Delete the evidence file, then open it | Pass | A warning said "OutboundLens: This file is no longer available. Scan the workspace again." |
| 15. Add a folder to the workspace | Pass | The notice appeared 0.26 s after the workspace file changed; the 47 results stayed and no scan started. |
| 16. Remove a folder that has results | Pass | The notice appeared 0.26 s after; all 74 results stayed. A new scan then showed 47 and cleared the notice. |

## Not done

- A real screen reader, a 320 px width, and typing in another file during a scan.
- Row 19: SC-010 needs someone unfamiliar with the product to read `docs/analysis-lifecycle.md`.
