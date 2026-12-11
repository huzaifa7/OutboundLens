# Performance: a category change and a typed character (F7, SC-004, SC-005)

Measured with `node scripts/measure-graph.ts` after `npm run build`. The script serves the built Webview under the extension's own content security policy, hands it generated scan results, and drives a headless Chromium-based browser. The time is from the change (a click on a category checkbox, or a character inserted into the search box) until the browser has painted the graph twice over, which is after the graph has been drawn. Each figure is the median and the worst of five changes, and for typed characters of the nine characters of `billing-1`.

| | |
|---|---|
| Date | 2026-12-11 |
| Machine | 13th Gen Intel Core i7-13620H, 16 logical processors, 16 GB |
| OS | Windows 11 (10.0.26200) |
| Browser | Edg/158.0.4370.61 (headless), node v24.3.0 |
| Content security policy violations | 0 in every run |

| Graph | Change | Median | Worst | Limit |
|---|---|---|---|---|
| 200 nodes, 300 lines | category | 24 ms | 25 ms | 200 ms (SC-004) |
| 200 nodes, 300 lines | typed character | 22 ms | 27 ms | 200 ms (SC-004) |
| 1,000 dependencies (1,020 nodes) | category | 51 ms | 61 ms | 1 s (SC-005) |
| 1,000 dependencies (1,020 nodes) | typed character | 22 ms | 53 ms | 1 s (SC-005) |

All four are well inside their limits, so nothing was changed for speed.

The graph, select, zoom and pan figures of the same run were unchanged from Feature 6 (200 nodes: appeared in 105 ms, select median 42 ms; 1,020 nodes: appeared in 195 ms, select median 97 ms).

The first run of the day failed to start (the page had not yet taken its first message while the machine was busy); the figures above are from the second run, which ran to the end.

## What is not measured here

The announcement of a typed search follows 300 ms after the last character by design (research R7); it does not hold up drawing the graph, so it is not part of these figures.
