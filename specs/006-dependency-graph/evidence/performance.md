# Graph performance

Measured with `node scripts/measure-graph.ts` after `npm run build`: the built Webview, under the extension's content security policy, in a headless browser with a 1400 × 900 window, given generated scan results.

**Machine**: Windows 11 (10.0.26200), 13th Gen Intel Core i7-13620H, 16 logical processors, 16 GB. Microsoft Edge 158.0.4370.61, Node 24.3.0.

"Appeared in" is from the results being sent to every node and line being painted. Zoom and pan are from the input being sent to the next painted frame, over five tries, and include the round trip to the browser.

## First measurement (2026-12-11, after User Story 1)

| Graph | Appeared in | Zoom: median / worst | Pan: median / worst | Select |
|---|---|---|---|---|
| 200 nodes, 300 lines (SC-004: drawn < 3 s, response < 200 ms) | 85 ms | 29 / 43 ms | 30 / 30 ms | Not built yet |
| 1,020 nodes, 1,000 lines (SC-005: response < 1 s) | 226 ms | 34 / 54 ms | 22 / 24 ms | Not built yet |

Content security policy violations: 0.

## After User Story 3 (2026-12-11)

Same machine and method. Selection is now built, and the script also checks that a node can be dragged.

| Graph | Appeared in | Select: median / worst | Zoom: median / worst | Pan: median / worst |
|---|---|---|---|---|
| 200 nodes, 300 lines (SC-004: drawn < 3 s, response < 200 ms) | 147 ms | 42 / 62 ms | 27 / 43 ms | 29 / 30 ms |
| 1,020 nodes, 1,000 lines (SC-005: response < 1 s) | 218 ms | 96 / 115 ms | 39 / 56 ms | 29 / 54 ms |

Dragging moves a node in both. Content security policy violations: 0.

Three faults that only showed in a real browser were found by this script and fixed: the selection bar pushed the graph down when a node was clicked (it is now below the graph); the floating label took clicks meant for the node under it; and **Fit to view**, **Reset view** and **Re-arrange** did not move the view once any node had been redrawn.

## Finished feature (2026-12-11)

Same machine and method, with all four user stories built.

| Graph | Appeared in | Select: median / worst | Zoom: median / worst | Pan: median / worst |
|---|---|---|---|---|
| 200 nodes, 300 lines | 83 ms | 42 / 47 ms | 34 / 43 ms | 30 / 33 ms |
| 1,020 nodes, 1,000 lines | 195 ms | 107 / 134 ms | 42 / 57 ms | 25 / 42 ms |

Dragging moves a node in both. Content security policy violations: 0.

| Criterion | Target | Worst measured | Result |
|---|---|---|---|
| SC-004: 200 nodes appear | within 3 s | 83 ms | Met |
| SC-004: selection, pan and zoom respond | within 200 ms | 47 ms | Met |
| SC-005: 1,000 dependencies, selection, pan and zoom respond | within 1 s | 134 ms | Met |

These are one machine's numbers, in a headless browser rather than inside VS Code.

## After the validation fixes (2026-12-11)

A large graph now opens zoomed in, so the script chooses **Fit to view** before timing responses, keeping every node on screen as before.

| Graph | Appeared in | Select: median / worst | Zoom: median / worst | Pan: median / worst |
|---|---|---|---|---|
| 200 nodes, 300 lines | 102 ms | 42 / 63 ms | 28 / 43 ms | 29 / 31 ms |
| 1,020 nodes, 1,000 lines | 180 ms | 84 / 122 ms | 40 / 51 ms | 23 / 42 ms |

SC-004 and SC-005 are still met. Content security policy violations: 0.
