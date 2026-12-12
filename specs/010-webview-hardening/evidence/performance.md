# Performance: the panel on small, medium, large and 5,000-dependency repositories

Measured for spec FR-021 to FR-023 and SC-007 to SC-009. The figure held against a limit is the **worst of 5 runs**. The 5,000-dependency size has no pass or fail time (FR-023).

## Where and how

| Item | Value |
| --- | --- |
| Machine | win32 10.0.26200, 13th Gen Intel(R) Core(TM) i7-13620H; 16 logical processors, 16 GB |
| Browser | Edg/158.0.4370.61, node v24.3.0 |
| Date | 2026-12-12 |
| Command | `npm run build` then `node scripts/measure-graph.ts --perf` (also run by `--check`) |
| Method | the built panel served under the extension's own policy, driven through a headless Chromium-based browser (1400 x 900); 5 runs of each measure, the worst held against the limit. |

## Results

| size | measure | median | worst | limit | result |
| --- | --- | --- | --- | --- | --- |
| size | measure | median | worst | limit | result |
| --- | --- | --- | --- | --- | --- |
| small, about 20 nodes | drawn | 77 ms | 80 ms | 1000 ms | ok |
| small, about 20 nodes | select | 39 ms | 41 ms | 100 ms | ok |
| small, about 20 nodes | pan | 29 ms | 45 ms | 100 ms | ok |
| small, about 20 nodes | zoom | 32 ms | 36 ms | 100 ms | ok |
| small, about 20 nodes | filter | 21 ms | 23 ms | 100 ms | ok |
| small, about 20 nodes | search | 22 ms | 30 ms | 100 ms | ok |
| small, about 20 nodes | inspect | 30 ms | 41 ms | 100 ms | ok |
| small, about 20 nodes | check-host | 0 ms | 13 ms | none | recorded |
| small, about 20 nodes | check-panel | 0 ms | 10 ms | none | recorded |
| medium, 200 nodes | drawn | 110 ms | 138 ms | 2000 ms | ok |
| medium, 200 nodes | select | 50 ms | 119 ms | 200 ms | ok |
| medium, 200 nodes | pan | 24 ms | 30 ms | 200 ms | ok |
| medium, 200 nodes | zoom | 29 ms | 34 ms | 200 ms | ok |
| medium, 200 nodes | filter | 34 ms | 38 ms | 200 ms | ok |
| medium, 200 nodes | search | 23 ms | 34 ms | 200 ms | ok |
| medium, 200 nodes | inspect | 43 ms | 85 ms | 200 ms | ok |
| medium, 200 nodes | check-host | 1 ms | 2 ms | none | recorded |
| medium, 200 nodes | check-panel | 2 ms | 2 ms | none | recorded |
| large, 1,000 dependencies | drawn | 409 ms | 482 ms | 2000 ms | ok |
| large, 1,000 dependencies | select | 198 ms | 253 ms | 500 ms | ok |
| large, 1,000 dependencies | pan | 32 ms | 73 ms | 500 ms | ok |
| large, 1,000 dependencies | zoom | 33 ms | 71 ms | 500 ms | ok |
| large, 1,000 dependencies | filter | 121 ms | 157 ms | 500 ms | ok |
| large, 1,000 dependencies | search | 33 ms | 154 ms | 500 ms | ok |
| large, 1,000 dependencies | inspect | 155 ms | 261 ms | 500 ms | ok |
| large, 1,000 dependencies | check-host | 4 ms | 6 ms | 200 ms | ok |
| large, 1,000 dependencies | check-panel | 3 ms | 7 ms | 200 ms | ok |
| stress, 5,000 dependencies | drawn | 2071 ms | 2071 ms | none | recorded |
| stress, 5,000 dependencies | select | 997 ms | 1171 ms | none | recorded |
| stress, 5,000 dependencies | pan | 97 ms | 141 ms | none | recorded |
| stress, 5,000 dependencies | zoom | 122 ms | 346 ms | none | recorded |
| stress, 5,000 dependencies | filter | 781 ms | 832 ms | none | recorded |
| stress, 5,000 dependencies | search | 106 ms | 722 ms | none | recorded |
| stress, 5,000 dependencies | inspect | 794 ms | 1470 ms | none | recorded |
| stress, 5,000 dependencies | check-host | 11 ms | 32 ms | none | recorded |
| stress, 5,000 dependencies | check-panel | 11 ms | 12 ms | none | recorded |

Every limit passed: the command exited 0. Checking the results message on the large size took at most 20 ms in the extension and 7 ms in the panel, against 200 ms.

## The 5,000-dependency case (FR-023)

The graph drew in 2.1 s. Interactions took between about 0.1 s and 1.5 s. The page's main thread was held for these longest stretches:

- drawing and moving: longest main-thread task 1026 ms
- opening the inspector: longest main-thread task 1085 ms
- filtering and searching: longest main-thread task 1384 ms

**The panel says it is busy (finding H-008, fixed).** From 500 nodes the panel draws a change after it has painted the line "Drawing the graph. This can take a few seconds.", which is a status for screen readers and keeps its space so nothing moves when it appears. `node scripts/measure-graph.ts --busy` (also part of `--perf`) measures it in the browser and fails if the line is later than 1 s:

| size | change | said busy after | drawing finished after | longest wait for a frame |
| --- | --- | --- | --- | --- |
| large, 1,000 dependencies | results arriving | 31 ms | 132 ms | 89 ms |
| large, 1,000 dependencies | a category change | 0 ms | 74 ms | 45 ms |
| stress, 5,000 dependencies | results arriving | 63 ms | 330 ms | 256 ms |
| stress, 5,000 dependencies | a category change | 4 ms | 382 ms | 267 ms |

The figures in the table above wait until the line has gone, so they measure the whole drawing and not only its first frame. The earlier run of the same command, before this change, on the same machine: drawn 4170 ms, select 3223 ms worst, longest main-thread tasks 2.3 s, 4.3 s and 6.3 s. Part of that gap may be the state of the machine on the day, not only the change; the measures were not interleaved.

The panel is not the editor: VS Code runs a Webview in its own process, so the editor window was not held. That is the design of the editor and was **seen in a real editor at 5,000 dependencies (T044): the editor window's longest wait was 46 ms on 1.150.0 and 7 ms on 1.149.1, while the panel's own was about 1.9 s** (T044). No mode, cap or warning is added (FR-023).

## Changed for speed

Nothing was changed to meet a limit: every limit was met as it stood (T036). What changed is that a large graph now says it is being drawn and is drawn in short pieces (H-008); small and medium graphs are drawn exactly as before.
