# Performance: Dependency Inspector

**Machine**: Windows 11 (10.0.26200), 13th Gen Intel Core i7-13620H, 16 logical processors, 16 GB. Microsoft Edge 158.0.4370.61, Node 24.3.0. Measured 2026-12-11.

## The inspector (SC-004, SC-009)

`node scripts/measure-graph.ts` after `npm run build`: the built Webview, under the extension's content security policy, in a headless browser with a 1400 × 900 window, with a graph of 200 nodes. "Shown" is from the click on the dependency to every evidence item being painted, over five tries. Figures are from the last two of three runs.

| Evidence items | Target | Median | Worst | Result |
|---|---|---|---|---|
| 100 | within 200 ms | 51–54 ms | 85 ms | Met |
| 500 | within 1 s | 79–86 ms | 126 ms | Met |

In the first run, and in earlier ones while the machine was busy, the worst figures were 141 ms (100 items) and 223 ms (500 items), still within target.

## The graph, compared with `main`

Selecting a dependency now opens the inspector, which makes the graph narrower, so the graph's own timings were compared with a build of `main` (65a9c31), alternating between the two.

| Select a node: median | `main` | This branch |
|---|---|---|
| 200 nodes, 300 lines | 51–62 ms | 62–73 ms |
| 1,020 nodes, 1,000 lines | 145–146 ms | 147–163 ms |

The first of the three rounds was several times slower for both builds and is left out.

The script's pan measurement needed a change: it dragged from the graph's top-right corner, which can have a node under it now that the graph is narrower.

## Fingerprinting files during a scan

A real scan of the largest fixture (`tests/fixtures/attribution`, 23 files with evidence) through the extension's scan controller, timed until the last fingerprint was taken. Median of seven alternating runs after one warm-up.

| | Scan time |
|---|---|
| Without fingerprinting | 1,672 ms |
| With fingerprinting | 1,649 ms |

The difference is within the noise. Reading and hashing all 66 files in the fixture, on its own, takes 14 ms, under 1% of the scan. The limit is 10%.
