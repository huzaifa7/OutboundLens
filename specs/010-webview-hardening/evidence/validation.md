# Validation in a real VS Code (task T044)

Done on 2026-12-12 with `node scripts/editor-pass.ts` (all four themes), `--version=1.149.1` (the minimum supported build) and `--large` (5,000 dependencies). The script starts the VS Code held in `.vscode-test` with the built extension, a throwaway profile and one theme, opens the panel with the command palette, presses **Scan workspace** on `tests/fixtures/hostile` (which holds the planted canary), and drives the panel through the editor's debugging port. It is run by hand; it needs a display and a quiet machine.

**Where:** Windows 11 (10.0.26200), 13th Gen Intel(R) Core(TM) i7-13620H, 16 logical processors, 16 GB. **VS Code:** 1.150.0 (current stable when the build was fetched) and 1.149.1 (the minimum supported is 1.149).

## What each run does, and the result

| Step | Result in all eight runs (4 themes x 2 builds) |
| --- | --- |
| Scan the hostile fixture | Complete; 24 nodes drawn |
| A string from the repository runs as script | No. `window.__outboundlensCorpusRan` stays unset |
| A handler or `javascript:` address planted in the panel | 0 elements |
| The planted canary, anywhere in the panel's text, attributes, titles or labels (whole or in pieces of 8 or more characters) | Not found |
| Select a dependency, open the inspector | Opens with 1 piece of evidence |
| Search "script", then reset | 24 nodes narrowed to 5, reset restored 24 |
| One category filter | 21 nodes left |
| Switch to List and back | Works; 44 rows |
| Contrast of every text, mark and focus stop, from the panel's computed styles in the editor's own colours | No failure (margins below) |
| Tab walk with real key presses | 23 stops in order: Check analyzer, Scan workspace, Graph, List, the search and filters, Reset, the graph controls, a graph node, the attribution link, then the inspector |
| 320 px wide, and 320 px with text at 200% | No sideways scroll (305 px of content in 305 px) |
| Content security policy violations | 0 |
| Requests the panel made to anything but the editor's own resource host (and only its two built files, `main.js` and `main.css`, from it) | 0 |
| Console errors in the panel | 0 |

### Thinnest contrast margins, the same on both builds

| Theme | Text (needs 4.5, large 3) | Marks (needs 3) | Focus mark (needs 3) |
| --- | --- | --- | --- |
| Light | 6.31, a button | 3.48, the search field's edge | 6.31 |
| Dark | 4.53, a button | 4.58, the search field's edge | 3.64 |
| High contrast dark | 7.96 | 7.37 | 8.18 |
| High contrast light | 5.47, the subtitle | 4.03 | 5.47 |

These match `measure-graph.ts --themes`, which used the same colours captured from this editor, so the two methods agree. Dark text is the thinnest margin of all (4.53 against 4.5); a theme change that darkens a grey would break it.

## 5,000 dependencies in the real editor (FR-023)

A generated workspace of 50 projects with 100 web addresses each: 5,050 nodes. The script answers a trivial query on the editor window and on the panel every 100 ms from the click on **Scan workspace** to the end of three interactions (fit, select, filter), and keeps the longest wait.

| Build | Scan and draw, from the click | Nodes drawn | Longest wait, editor window | Longest wait, panel | Status line |
| --- | --- | --- | --- | --- | --- |
| 1.150.0 | 5.4 s | 5,050 | 46 ms | 1,857 ms | present |
| 1.149.1 | 5.0 s | 5,050 | 7 ms | 1,901 ms | present |

**The editor does not freeze**: its window answered within 46 ms throughout. **The panel** waits up to about 1.9 s for an answer at the heaviest moments and says "Drawing the graph. This can take a few seconds." while it draws (finding H-008, fixed).

## Observation recorded as finding H-009

Pressing **Fit to view** on this 24-node graph in the real editor zooms below half size (0.5 is the readable limit), where nodes drop their text by design (Feature 7, FR-027). In that state a dependency's category is told by fill colour only until the node is pointed at, focused or selected, when a label appears; the legend and the list say it in words. The colour check flagged this the first time because the script had pressed Fit to view. No change was made; see `findings.md`.

## The guide read against SC-013

`docs/security-and-accessibility.md` was read for the three things SC-013 asks of an unfamiliar developer:

| Question | Where the guide answers | Judged |
| --- | --- | --- |
| What does the product protect? | "What the panel protects": text from the repository is untrusted and stays text; strict policy; only its own files; every message checked | Answered in plain words |
| Does it send anything out? | "Nothing is sent anywhere": a scan runs on your machine; the panel makes no network request | Answered, and now backed by 0 requests in the real editor |
| How is it used by keyboard? | "Using the panel by keyboard": a table of tasks with keys | Answered; the stated tab order matches the order seen in the real editor, and Escape closing the inspector is in the code and the keyboard-walk test |

**Not done:** the read was made by the author's assistant, not by a developer who is new to the product, so SC-013 as worded (a person unfamiliar with the product) is **not yet met**. It needs a person to read the guide cold and say the three things back.

## Not run

| Item | Why |
| --- | --- |
| A screen reader | The maintainer marked the pass (T045) complete without step results; nothing is recorded |
| macOS and VS Code for the Web | Not available; stated in the guide as not verified |
| The editor's own zoom to 200% | The script narrows the Webview frame to 320 px and doubles the panel's font-size variable instead, which tests the panel's layout, not the editor's zoom path |
| Forced colours (Windows contrast themes) | The four built-in themes were used; they are the editor's own high-contrast themes, not the system's forced colours, which the browser check covers |
| A person reading the guide cold | See above |
