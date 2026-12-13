# Network and data-flow inspection

Run on 2026-12-13 on Windows 11 with `npm run release:install`, against the built 0.1.0 package installed into an empty profile, on VS Code 1.149.1 and 1.150.0.

## Result

| Check | 1.149.1 | 1.150.0 |
| --- | --- | --- |
| Requests from the panel outside the editor's own resource host | 0 | 0 |
| Connections of the editor's processes that leave the machine | 0 (21 samples in 23 s) | 0 (19 samples in 23 s) |
| Planted secret in any file of the profile's `logs` folder | none (136 files) | none (142 files) |
| Networking modules or calls in the source and in `dist/extension.js` | none | none |
| Networking libraries referenced by the analyzer's assemblies | none | none |
| Scan with the network removed (Linux, [release-candidate run 49137747345](https://github.com/huzaifa7/OutboundLens/actions/runs/49137747345)) | passed | passed |

## What was watched

1. **Panel requests**: every request the panel's page makes, over the scan, the graph, the inspector, opening source evidence, search, filter and the list view, twice (before and after installing again).
2. **Connections**: every process whose command line uses the throwaway profile, and every process they start, including the analyzer, from before the editor opens until both passes are closed. One long-running PowerShell asks for connections and processes together, about once a second. The check fails if it can never read them, if it never sees a process of the editor, or if it never sees the analyzer.
3. **Log folder**: the last step scans `tests/fixtures/hostile`, which holds the planted secret, with the OutboundLens channel at its most detailed level, then reads every file of the profile's `logs` folder, as UTF-8 and UTF-16. It requires the product's own events to be there, so an empty log does not pass.
4. **Code**: `tests/security/no-egress.test.ts` (extension and panel sources and the built extension) and `NetworkReferencesTests.cs` (the analyzer's five assemblies).

## One thing that had to be set aside

The first run failed: the editor connected to two addresses on port 443. An editor with no OutboundLens at all made the same connections, from its own Chromium network service, to `main.vscode-cdn.net` (`chat.json`, `marketplace.json`, `core/stable.json`). That one host is now made unresolvable for the editor's network stack (`--host-resolver-rules`), and the rule stays "no connection leaves the machine" for the whole process tree. The setting does not reach the extension host or the analyzer, and the panel's own requests are still recorded.

## What this cannot see

- A connection that opens and closes between two samples (about one second on Windows).
- A connection of a process that lives for less than one sample and is not a child that was ever listed.
- A connection to `main.vscode-cdn.net` made through the editor's network service; the product has no code that asks for it.
- UDP traffic, including name look-ups, which the connection list does not show.
- Anything macOS does differently: Windows and Linux were run.

The run with the network removed covers the first two on Linux, and passed. Earlier runs, on Windows, were judged while the check kept only the last parent of each process (finding R-013, fixed); the four jobs of the run above were judged after the fix.

## A second request of the editor's own, on Linux

The first release-candidate run showed it (finding R-011): at startup Chromium downloads its spell-check dictionary from `redirector.gvt1.com`, with or without OutboundLens. A bare VS Code 1.150.0 in a Linux container, its network log on, asked for `main.vscode-cdn.net` and that dictionary and nothing else; with both hosts made unresolvable it made no connection. The check blocks both.
