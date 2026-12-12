# Screen-reader pass: OutboundLens panel

For the maintainer. One pass with a real screen reader (for example NVDA on Windows). Fill the blanks as you go. A step that fails is fixed, or recorded as an exception in `findings.md`.

## Setup

| Item | Value |
| --- | --- |
| Screen reader and version | |
| VS Code version | |
| Theme | |
| Operating system | |
| Date | |

Get ready:

1. Run `npm run build`, then press F5 in this repository (or install the built `.vsix`) so the extension is running.
2. Open the `tests/fixtures` folder as the workspace, for steps 1 to 15. For step 18 open `tests/fixtures/hostile`. For step 19 open the large workspace made by `node scripts/editor-pass.ts --write-large=<an empty folder>` (50 projects, 5,000 dependencies).
3. Open the panel with **OutboundLens: Open** from the command palette (F1). Keep the mouse unused.

The things to listen for are the panel's live regions (the scan status, "Showing N of M dependencies", the inspector line, the busy line), so turn the screen reader's speech on, not only its braille or highlight.

## Steps

Mark **P** (pass) or **F** (fail). "Heard" is what the reader said.

| # | Do | Should hear | Heard | P/F |
| --- | --- | --- | --- | --- |
| 1 | Tab to the first control | Its name and role (button). The panel title is reachable as a heading | | |
| 2 | Press Enter on "Check analyzer" | The analyzer state is announced without moving focus | | |
| 3 | Tab to "Scan workspace", press Enter | "Scanning" or similar, then the finished summary (counts) | | |
| 4 | Start a scan of the large workspace (step 19) and, while it runs, tab to "Cancel", press Space | "The scan was cancelled", and focus goes somewhere named, not lost | | |
| 5 | Tab to the Graph and List buttons | Each name, and which view is current | | |
| 6 | Switch to List, then back to Graph | The view change is clear; no stale text | | |
| 7 | Tab to "Search dependencies", type part of a name | The edit field name; then "Showing N of M" after a short pause | | |
| 8 | Tab to a filter checkbox, press Space | Its name, checked or unchecked, and the new count | | |
| 9 | Tab to the zoom and fit buttons | Names; pressing them does not trap focus | | |
| 10 | Tab into the graph, move between nodes with arrow keys | Each node: its name, kind, and number of connections | | |
| 11 | Press Enter on a node | The inspector opens and its heading is read | | |
| 12 | In the inspector, move through the items | Evidence entries with their source file | | |
| 13 | Tab to a piece of evidence (its file link is named like `appsettings.json:3:1`) and press Enter | The link's name and hint; the file opens beside the panel at that line | | |
| 14 | Press Escape | The inspector closes and focus returns to the node | | |
| 15 | Find the legend ("Hide legend") and the graph library's "React Flow attribution" link | The legend text can be read and hiding it works; the attribution link has a name | | |
| 16 | Open a folder with no .NET files (a folder with one text file) and scan | "This does not look like a supported repository…" is read plainly | | |
| 17 | Open the panel with no folder open | "Open a folder to scan it." is read | | |
| 18 | Scan `tests/fixtures/hostile` and move through the nodes and the inspector | Names such as `<script>…` and `javascript:…` are read as plain text, nothing runs and nothing is opened | | |
| 19 | Scan the large workspace (5,000 dependencies) | "Drawing the graph. This can take a few seconds." is announced, then the scan summary and "Graph drawn."; focus stays where it was | | |
| 20 | After a scan, change and save a settings file in the workspace | "The workspace has changed since this scan, so these results may be out of date…" is announced once | | |

## Anything that could not be done

(Write here, with the step number. A step you could not set up is marked "not tried", not P.)

Steps 4, 16 and 17 need a particular situation; if one cannot be made, say so here. Making the scan fail on purpose is not on the list because it needs the analyzer to be broken by hand; if you do break it, note what was read.

## Verdict

Maintainer decision (2026-12-12): the screen-reader pass is marked complete. No per-step results were returned with it, so none are recorded here and no step is shown as passed or failed.

- [ ] Every step passed
- [ ] Some steps failed; each is fixed or recorded in `findings.md` (list ids):
