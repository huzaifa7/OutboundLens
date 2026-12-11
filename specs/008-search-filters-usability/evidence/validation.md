# Validation in real VS Code (F7)

Date 2026-12-11. VS Code 1.150.0 (the test build), the extension loaded from this branch, scanning `tests/fixtures/classification` (2 applications, 27 dependencies). Driven over the debugging protocol with real key and click events, and read back from the page. Machine: 13th Gen Intel Core i7-13620H, 16 GB, Windows 11.

## Rows of quickstart.md

| # | Result | How it was checked |
|---|---|---|
| 1 | Pass | Database: 5 nodes drawn, "Showing 4 of 27 dependencies. Category: Database. 1 application hidden." |
| 2 | Pass | Database and Messaging: 9 nodes, "Showing 8 of 27 …" |
| 3 | Pass | Reset: 29 nodes, "Showing all 27 dependencies." A moved node returning to its place is covered by `graph-filtered.test.tsx`, not tried by hand |
| 4 | Pass | A file fragment (`appsettings`) gave 19 of 27. The name and host fragments tried (`sql`, `EXAMPLE`) are not in this fixture and rightly found nothing; letter case and `\` against `/` are covered by `filters.test.ts` |
| 5 | Not run by hand | The planted password is not in this fixture. Covered by `filters.test.ts` ("never finds the planted secret") and the e2e test that sends the canary as search text |
| 6 | Pass | Database with the search `orders`: "Showing 2 of 27 … Category: Database. Search: “orders”." |
| 7 | Pass | A search that matches nothing says "No dependencies match." with a reset |
| 8 | Pass | Option off: 25 of 27, "Unclassified: left out (2 hidden)"; on: all 27 again |
| 9 | Pass | With a database selected, turning Messaging on (Database off) closed the inspector and the line said "Selection cleared because of the filter." |
| 10 | Pass | A selected database stayed selected, inspector open and no message, when Cache was added |
| 11 | Not run by hand | Covered by `graph-filtered.test.tsx` (no `setViewport`, positions unchanged); the fit is React Flow's own for the nodes it is given |
| 12 | Pass | Graph to list and back kept the same line; the list showed 6 entries for 6 shown |
| 13 | Pass | Search `orders` and Database, close the editor, reopen: the same filters and text |
| 14 | Partly | DOM order is search, five categories, unclassified option, reset, then the graph and one node stop. Real Tab presses were not driven; `filter-bar-a11y.test.tsx` checks order and names |
| 15 | Not run | No screen reader was used. The live region and its 300 ms timing are tested in `filter-bar-a11y.test.tsx` and `filter-search.test.tsx` |
| 16 | Pass | See the contrast table below |
| 17 | Not run by hand | Every category is text in the filter, legend and node; tested in `filter-categories.test.tsx` |
| 18 | Pass for the bar | At 320 px with text at 200% the filter bar wraps (200 px wide, no element past the edge) and the graph stays 322 px high. The page as a whole is 906 px wide at that setting, which is the existing toolbar and graph, not the bar |
| 19, 20, 21 | Not run by hand | Covered by `filter-selection.test.tsx` and `filters.test.ts` |
| 22 | Pass | With Database on the option stays shown and says "Not shown while a category is on." |
| 23 | Pass | After reloading the window the line was back to "Showing all 27 dependencies." |

## Contrast (SC-007)

Measured from computed styles: text against the background it sits on, borders and focus outlines against the background around them. Limits: text 4.5:1, borders and focus 3:1.

| Theme | Text (lowest) | Search box and group border | Focus outline |
|---|---|---|---|
| Dark Modern | 4.53 (reset button) | 4.58 | 8.10 |
| Light Modern | 6.31 | 3.48 | 11.20 |
| High Contrast | 10.26 and up (21 for most) | 7.37 | 21 |
| High Contrast Light | 8.98 | 4.03 | 14.55 |

The first measurement failed: with the themes' own border colours the borders were 1.2 to 1.6:1 and the focus outline in the dark theme 2.87:1. The bar now takes its border from the foreground colour at 60% (`--filter-border`) and its focus outline is 2px in the foreground colour. The figures above are after that change.

## Not done

A screen reader was not run, real Tab presses were not driven, and greyscale was not viewed; those rows rest on the unit tests named above.
