# Validation: Dependency Inspector

## In real VS Code during User Story 2 (T028)

2026-12-11. VS Code 1.150.0 on Windows 11, extension run from source, a copy of the classification fixture, driven with real mouse and keyboard input.

| Quickstart row | Result |
|---|---|
| 2. Click a code reference | Pass. `Clients.cs` opened beside OutboundLens, cursor at line 18, column 25, keyboard in the editor; graph and inspector stayed visible |
| 3. Space on an item | Pass. The file showed beside OutboundLens, focus stayed on the item, and Tab went to the next one. The Webview did not need to take focus back |
| 4. Three more items | Pass. All opened in the same column, in one preview tab |

### The changed-file warning

The first build held a warning back while an earlier one for the same file had not been dismissed. That failed: the warning slid off screen after about 10 seconds, VS Code did not tell the extension, and opening the file again gave nothing.

The warning is now given every time. With that build:

| Do | Result |
|---|---|
| Open an unchanged file | No warning |
| Edit it, open twice in a row | One warning on screen |
| Wait for it to slide away (12 seconds), open again | The warning is given again |
| Look in the notification centre | One entry: VS Code replaces an identical notification |
| Undo the edit, save, open again | No warning |

FR-029 is met as written.

## Every row of quickstart.md "In VS Code" (T038)

2026-12-11. VS Code 1.150.0 on Windows 11, the packaged build's code run from source, fresh copies of the classification and attribution fixtures (so no fixture was changed), real mouse and keyboard input sent through the editor's debugging protocol. Dark theme unless stated.

| # | Result | What was seen |
|---|---|---|
| 1 | Pass | Selecting `Catalogue.invalid:443` opened the inspector: name, HTTP/API, Confirmed, masked address, the note, "3 pieces of evidence", then Shop.Api (own files: a code reference and a configuration entry) and Shop.Worker (a configuration entry) |
| 2 | Pass | Clicking a code reference opened `Clients.cs` beside OutboundLens at line 18, column 25, with the keyboard in the editor; graph and inspector stayed visible |
| 3 | Pass | Space on an item showed the file, left the keyboard on that item, and Tab moved to the next |
| 4 | Pass | Three more items all opened in the same column, in one preview tab |
| 5 | Pass | A configuration entry opened at line 2, column 19 from the inspector, and at line 2 from the list. From the list it uses the same editor call as before this feature |
| 6 | Pass | After appending a line, opening the evidence again opened the recorded line and showed "This file has changed since the scan, so the line may no longer be right." with **Scan again**. It stays one warning however often it is opened, and is given again after it has slid away (see above) |
| 7 | Pass | After restoring the file's contents and saving, no warning |
| 8 | Pass, after a fix | With the file moved away while VS Code still held it, the first build showed the changed-file warning instead. It now says "This file is no longer available. Scan the workspace again." with **Scan again**, and the inspector is unchanged |
| 9 | Pass | At 1,206 px the inspector is beside the graph; with a file open beside it the view is 595 px and the inspector is below, still on the same dependency and scrolled to the same place; closing the file's group put it beside again |
| 10 | Pass | After zooming, dragging the graph and scrolling the inspector, opening another file in the same group and going back left the zoom, position, selection and scroll exactly as they were |
| 11 | Pass | Shared (`common.invalid`): labelled Shared, the reason and project given, no application named. Unattributed (`root.invalid`): labelled Unattributed, "No project contains this file." |
| 12 | Pass | Selecting Shop.Api closed the inspector and showed the bar: "Shop.Api, Web application or API, 25 dependencies" |
| 13 | Pass | Keyboard only: Tab into the graph, arrow keys to a dependency, Enter selected it, Tab reached the inspector (after React Flow's own attribution link, which is also a stop after the graph on the graph alone), Shift+Tab from **Show in list** returned to the node with the inspector still open, Escape closed it with the keyboard back on the node |
| 14 | Pass | Dark, light, high-contrast dark and high-contrast light each applied their own colours to the inspector (checked from its computed text and border colours); dark and both high-contrast themes were looked at and are readable, with a visible border in the high-contrast themes. Status and ownership are words in every case |
| 15 | Pass | The text of the inspector of all 27 dependencies in the classification fixture, which plants `OUTBOUNDLENS_CANARY` in five files, was searched; none contained it, nor did the whole page |

### Faults this found

- **A deleted file the editor still held** (row 8): VS Code keeps a document it has shown, so opening it succeeded. The host now checks that the file still exists before opening it. A unit test covers it.
- **The warning was held back** (T028 above): replaced by giving it every time.
- **The guard against file access** (found by `npm test`): a test said the extension host must never touch the file system. The host now reads evidence files by design (ADR 0007), so the test now allows exactly one file, `scan/file-fingerprints.ts`, and checks that it only reads.
- **A wrong sentence in the user guide** about where the list opens files, corrected.
