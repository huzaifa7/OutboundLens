# Accessibility-tree walk of the screen-reader script (not a screen-reader pass)

Done 2026-12-12 with `node scripts/a11y-pass.ts` in a real VS Code 1.150.0 (Windows), dark theme. For each of the 20 steps of `screen-reader-script.md` it reads what the browser computes for the focused element (role, name, state, hint: the source NVDA and the other readers use in VS Code) and the text each live region received, with the time. **Nothing was spoken.** It cannot say how a reader phrases a name, or whether it announces a region that changes for a moment. It shows what the panel gives a reader, so that the person's pass (task T045) can be short and aimed. It does not replace that pass, and T045 stays open until the sheet is returned.

| Step | What the tree and live regions showed | Result |
| --- | --- | --- |
| 1 | First stop is button "Check analyzer"; one heading, H1 "OutboundLens" | as expected |
| 2 | Focus stays on the button; live: "Checking analyzer…" then "Analyzer connected (placeholder) v0.1.0" | as expected |
| 3 | Live: "Scanning…" then "Scan complete: 2 applications, 5 dependencies, 0 shared or unattributed." | as expected |
| 4 | "Cancel" reached during a large scan; after Space focus moves to "Scan workspace"; live: "Scan cancelled: 50 applications, 0 dependencies, 0 shared or unattributed, 5000 results not yet organised found before it stopped." | works; the sentence reads awkwardly (see below) |
| 5 | button "Graph" pressed=true, button "List" pressed=false | as expected |
| 6 | Switching views says nothing in a live region; only the pressed state tells a reader which view is current | check by ear |
| 7 | searchbox "Search dependencies"; live: "Showing 0 of 5 dependencies. Search: “Redis”. 2 applications hidden." | as expected |
| 8 | checkbox "HTTP/API" checked=false then true; live: "Showing 2 of 5 dependencies. Category: HTTP/API. 1 application hidden." | as expected |
| 9 | "Zoom in", "Zoom out", "Fit to view", then "Reset view": all named, focus not trapped | as expected |
| 10 | One tab stop in the graph; arrow keys reach dependencies. Names: "BaseUrl, dependency, HTTP/API, unresolved, used by BasicWebApi" | as expected |
| 11 | Heading "orders-dev.example.com"; live: "orders-dev.example.com, 2 pieces of evidence" | as expected |
| 12 | Order: attribution link, Show in list, Close, then the evidence link "basic-webapi/Program.cs:6:73" with hint "Enter opens the file. Space shows it and keeps you here." | as expected |
| 13 | Enter opens Program.cs in a second editor group | as expected |
| 14 | Escape closes the inspector and focus returns to the same node | as expected |
| 15 | "Hide legend" and link "React Flow attribution" both named; legend text readable | as expected |
| 16 | "This does not look like a supported repository…" is in the page, with "Scan complete: no configuration or source files found." in the status region | as expected |
| 17 | After Scan with no folder: live "Open a folder to scan it." in the existing status region | as expected |
| 18 | Hostile names are exposed as plain text in the node names; no script ran | as expected |
| 19 | The status region that is always on the page says "Drawing the graph. This can take a few seconds.", then "Graph drawn." (792 ms later in the last run); nothing is added with its text | ok (was a gap, finding H-010, fixed) |
| 20 | Live: "…these results may be out of date. Scan the workspace to refresh." appended to the existing scan status | as expected |

## Gaps and things to listen for

1. **Step 19, the busy message (a probable gap, now fixed as H-010).** *Earlier result, kept for the record:* The `role="status"` line is added to the page for a large graph in the same moment its text is set, and the text is gone about a third of a second later. Readers generally announce a change inside a live region that was already on the page, not one that appears with its text, and they may skip text that is removed before they speak it. The scan status line does announce "Scan complete: 50 applications, 5000 dependencies…", so the person is told the scan finished, but not that the graph is still being drawn. A person must listen at this step.
2. **Step 6, a view switch is silent.** Only the pressed state of Graph and List says which view is showing. This is a normal toggle-button pattern; listen for whether it is enough.
3. **Regions added with their text.** On the first graph, `filter-indication` ("Showing all 5 dependencies.") and, for a search with no match, the "No dependencies match." block are added to the page already holding their text. Each is also covered by an existing region that changes (the scan status and the filter indication on later changes), so nothing is lost, but they are not announced themselves.
4. **Wording, not accessibility.** After a cancelled scan the status reads "…5000 results not yet organised found before it stopped." which is hard to follow aloud.
