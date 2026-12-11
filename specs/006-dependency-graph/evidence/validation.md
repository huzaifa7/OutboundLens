# Validation

## Automated (2026-12-11, Windows 11)

| Command | Result |
|---|---|
| `npm run check` | Passed |
| `npm run build` | Passed, no warnings |
| `npm test` | Passed: scripts 267, extension 385, Webview 330, analyzer unit 1,407, analyzer integration 61, VS Code 6, end to end 7 |
| `npm run package` | Passed: `outboundlens-0.1.0.vsix`, 4.15 MB |
| `npm run package:verify` | Passed: 23 entries, required content present, nothing forbidden |
| `node scripts/measure-graph.ts` | SC-004 and SC-005 met ([performance.md](performance.md)) |

The Webview security policy (`src/extension/src/panel/csp.ts`) is unchanged.

## In VS Code (2026-12-11)

At the maintainer's request these were run by Claude, driving VS Code 1.150.0 with a separate profile through its debugging port, on the classification fixture (2 applications, 27 dependencies, 28 lines). The panel was 1206 x 651.

| # | Step in [quickstart.md](../quickstart.md) | Result |
|---|---|---|
| 1 | Graph first, arranged, nothing overlapping | **Problem 1**: arranged and fitted at 42% zoom, where no node shows any text |
| 2 | Graph matches the list (SC-001) | Counts match; not compared item by item here (covered by `graph-describe` tests) |
| 3 | Legend and node labels | Present; node text needs zooming in |
| 4 | Select, then **Show in list** | Passed: the list opened at the application, with focus on it |
| 5 | Keyboard only (SC-006) | Passed for Tab, arrows, Enter, Escape, Shift+arrows, Ctrl+arrows, `+`, `-` and `0`, with a visible focus outline. Space and the toolbar buttons were not pressed from the keyboard |
| 6 | Scan again keeps the graph and moved nodes | Passed: 3 moved nodes stayed put, the graph never emptied |
| 7 | Cancel a re-scan | Passed: graph kept and labelled as from the earlier scan |
| 8 | Hide and reopen the panel | Passed: selection, positions and zoom identical. A view never zoomed by the user is fitted again |
| 9 | Empty folder | Passed: "This does not look like a supported repository" |
| 10 | Light, dark, high-contrast and high-contrast light themes (FR-011) | Text, lines and legend readable. **Problems 2 and 3** |
| 11 | No planted secret in the graph or list (SC-008) | Passed |

The attribution fixture was not run.

## SC-003 timing check

**Not passed or failed: it still needs a person. A simulated run suggests it would take longer than 10 seconds.**

On 2026-12-11, after the fixes below, Claude ran it with a scripted pointer and deliberate pauses, on `node scripts/measure-graph.ts --show` in a 1282 x 780 window, reading names from screenshots and checking them against the data afterwards.

| Part | Result |
|---|---|
| One click makes all the application's dependencies stand out | Yes: 10 of 10 highlighted, the rest faded |
| All can be named | Yes: 10 named, none missed or wrong |
| Within 10 seconds | Unlikely: scrolling and clicking took about 8 s, and one dependency then needed a drag (about 4 s more), before allowing time to read ten names |

What slows it down:

- The graph starts half-way down the page, so the page has to be scrolled first.
- Not all 60 nodes fit at the opening zoom, and nothing says how many dependencies the selected application has, so there is no way to know whether some are still out of view.
- The selected node's floating label covers the application above it.

To time it by hand: `node scripts/measure-graph.ts --show`, click one application, and name all its dependencies within 10 seconds.

## Problems found

1. **No names in the first view.** Fitting 29 nodes needs 42% zoom, and below 50% node text is left out.
2. **High contrast loses the category colours.** Every dependency's colour bar takes the theme's contrast colour, so the legend's swatches match nothing in the graph. The category is still written on each node.
3. **Faded nodes are hard to read** in all four themes, most in high contrast, while something is selected.
4. **Look-alike nodes sound the same.** Three `pay.invalid` and three `HttpClient.BaseAddress` dependencies have identical spoken descriptions; on screen they differ by file and line.

## Fixes (2026-12-11)

All four were fixed and checked again in VS Code on the same fixture. The results above are from before.

| Problem | Fix | Seen in VS Code |
|---|---|---|
| 1 | The graph opens no smaller than 50% zoom, starting at its top left if it does not all fit (FR-035) | Opened at 50%; 0 of 29 nodes without text. **Fit to view** still shows everything |
| 2 | In high contrast a dependency's left bar keeps its category colour | All six bar colours match the legend in both high-contrast themes |
| 3 | In high contrast, faded items are drawn at 0.6 opacity instead of 0.25 | Faded names readable; selection still stands out. Light and dark themes are unchanged |
| 4 | Spoken descriptions include the file and line, or project path, that the node shows | No two of the 29 descriptions are the same |

Afterwards `npm run check`, `npm test`, `npm run package` and `npm run package:verify` all passed, and the performance targets are still met ([performance.md](performance.md)).

## Changes after the simulated timing check (2026-12-11)

Checked in a browser at 1282×780 with the generated graph of 10 applications and 50 dependencies.

| Change | Seen |
| --- | --- |
| The panel scrolls to the graph when results arrive (FR-037) | Scrolled as far as the page allows; the toolbar, the whole graph area and the legend were in view |
| The selection bar counts an application's dependencies (FR-036) | “8 dependencies”, with 8 lines highlighted; the bar was in view without scrolling |

## SC-003 at the smaller size (2026-12-11)

SC-003 was reduced from 10 applications and 50 dependencies, which the maintainer judged extreme, to 3 and 30. Both runs below were done by Claude from screenshots, at 1282×780; they are not the maintainer's check (T048).

| Graph | Dependencies of the selected application | Off screen at first | All named after |
| --- | --- | --- | --- |
| 10 applications, 50 dependencies | 9 | 2 | 16.8 s |
| 3 applications, 30 dependencies | 12 | 0 | 6.6 s |

A further run was made at the maintainer's request after the change was merged, on `main` (`d78b26f`): `node scripts/measure-graph.ts --show`, using a copy of the script that also lets the browser be controlled. Claude selected `identity-api-3` and named all 5 of its dependencies, none missed or wrong, 5.7 s after the graph appeared. All 5 were on screen. **Within the 10 s limit.** An application with 5 dependencies is an easier case than the one with 12 above.

The maintainer accepted this run in place of their own check, and T048 was marked done on that basis (2026-12-11). The attribution fixture was not tried by hand in VS Code.
