# Hardening report: the panel's security, accessibility and performance

Feature 9. Written from the suite's audit records and the recorded measurements. Hostile strings are named by their corpus entry, not quoted. No repository content, scan path or secret appears here.

## 1. Verdict

Run on 2026-12-12, on the working tree built on commit 8b87f0d (committed afterwards on branch `010-webview-hardening`).

| Area | Verdict | Why |
| --- | --- | --- |
| Security | **Pass** | 22 audit records, every one proved by a named test that exists; the security suite passes; each of 10 weakened controls made a named test fail (one gap found and closed); no critical or high finding is open. |
| Accessibility | **Pass on automated and scripted checks; no real screen-reader evidence** | The structural, keyboard, focus, contrast, reflow, forced-colour and reduced-motion checks pass. The one pass with a real screen reader (T045) was marked complete by the maintainer on 2026-12-12 without per-step results, so what a screen reader says is not evidenced here beyond the accessibility-tree walk. The maintainer accepted release on that basis (2026-12-12). |
| Performance | **Pass** | Every limit of SC-007 to SC-009 is met on the recorded machine; the 5,000-dependency case is measured and recorded, and the panel says when it is drawing (finding H-008, fixed). |
| Third-party code | **Pass** | 17 components shipped in the panel, all with a licence; `npm audit --omit=dev --audit-level=high` found 0 vulnerabilities. |

## 2. Scope

| Environment | State |
| --- | --- |
| VS Code 1.149 (the minimum), Windows and Linux | Covered by the `editor-minimum` CI job (editor suites) |
| The current stable VS Code, Windows and Linux | Covered by the `build-test` CI job (editor suites) |
| A real VS Code 1.149.1 and 1.150.0, four themes, Windows | Run by hand on 2026-12-12 with `scripts/editor-pass.ts`: no failure ([validation.md](validation.md)) |
| macOS | **Not verified** |
| VS Code for the Web | **Not verified** |

## 3. Audit

Every kind of message and every place text from the repository is shown. `tests/security/inventory.test.ts` fails if the schema or the panel's files gain something with no record here.

| id | what it carries and who controls it | how it is made safe | proved by | not checked |
| --- | --- | --- | --- | --- |
| msg.WebviewReady | The panel, announcing it has loaded; no data | the shape check against the schema, the type allow-list and the version check, and the 1 MiB size ceiling | tests/security/messages-both-ways.test.ts: panel to host: the router refuses every mutant<br>tests/extension-unit/message-router.test.ts: routes each allowed message to its handler | none |
| msg.WebviewPong | The panel, answering a ping with its nonce | the shape check against the schema, the type allow-list and the version check, and the 1 MiB size ceiling | tests/security/messages-both-ways.test.ts: panel to host: the router refuses every mutant<br>tests/extension-unit/message-router.test.ts: routes each allowed message to its handler | none |
| msg.WebviewRequestAnalyzerHealth | The panel, asking for the analyzer check; no data | the shape check against the schema, the type allow-list and the version check, and the 1 MiB size ceiling | tests/security/messages-both-ways.test.ts: panel to host: the router refuses every mutant<br>tests/extension-unit/message-router.test.ts: routes each allowed message to its handler | none |
| msg.WebviewRequestScan | The panel, asking for a scan; carries no path (the host chooses) | the shape check against the schema, the type allow-list and the version check, and the 1 MiB size ceiling | tests/security/messages-both-ways.test.ts: panel to host: the router refuses every mutant<br>tests/extension-unit/message-router.test.ts: routes each allowed message to its handler | none |
| msg.WebviewCancelScan | The panel, asking to stop a scan; no data | the shape check against the schema, the type allow-list and the version check, and the 1 MiB size ceiling | tests/security/messages-both-ways.test.ts: panel to host: the router refuses every mutant<br>tests/extension-unit/message-router.test.ts: routes each allowed message to its handler | none |
| msg.WebviewOpenSource | The panel, naming a finding id to open; no path or line (the host looks them up) | the shape check against the schema, the type allow-list and the version check, and the 1 MiB size ceiling | tests/security/messages-both-ways.test.ts: panel to host: the router refuses every mutant<br>tests/extension-unit/message-router.test.ts: routes each allowed message to its handler<br>tests/extension-unit/open-source.test.ts: no longer available | none |
| msg.WebviewSaveGraphView | The panel, with the view to remember: ids, positions, filters, search text (at most 500 characters) | the shape check against the schema, the type allow-list and the version check, and the 1 MiB size ceiling | tests/security/messages-both-ways.test.ts: panel to host: the router refuses every mutant<br>tests/extension-unit/message-router.test.ts: routes each allowed message to its handler<br>tests/extension-unit/message-router.test.ts: rejects a graph view that is not as agreed | none |
| msg.HostPing | The host, with a nonce to return | the shape check against the schema, the type allow-list and the version check, in the panel's own checker; no size ceiling (the host builds these) | tests/security/messages-both-ways.test.ts: host to panel: the panel refuses every mutant<br>tests/webview-unit/bridge.test.ts: delivers valid Host → Webview messages to subscribers | none |
| msg.HostAnalyzerHealth | The host, with the analyzer check result or a diagnostic | the shape check against the schema, the type allow-list and the version check, in the panel's own checker; no size ceiling (the host builds these) | tests/security/messages-both-ways.test.ts: host to panel: the panel refuses every mutant<br>tests/webview-unit/bridge.test.ts: delivers valid Host → Webview messages to subscribers | none |
| msg.HostScanStatus | The host, with the scan state, progress, summary or a diagnostic | the shape check against the schema, the type allow-list and the version check, in the panel's own checker; no size ceiling (the host builds these) | tests/security/messages-both-ways.test.ts: host to panel: the panel refuses every mutant<br>tests/webview-unit/bridge.test.ts: delivers valid Host → Webview messages to subscribers | none |
| msg.HostScanResults | The host, with the results the analyzer found in the repository (untrusted text in many fields) | the shape check against the schema, the type allow-list and the version check, in the panel's own checker; no size ceiling (the host builds these) | tests/security/messages-both-ways.test.ts: host to panel: the panel refuses every mutant<br>tests/webview-unit/bridge.test.ts: delivers valid Host → Webview messages to subscribers<br>tests/security/render-hostile.test.tsx: draws the same elements and attribute names as its benign twin | none |
| msg.HostGraphView | The host, with the remembered graph view | the shape check against the schema, the type allow-list and the version check, in the panel's own checker; no size ceiling (the host builds these) | tests/security/messages-both-ways.test.ts: host to panel: the panel refuses every mutant<br>tests/webview-unit/bridge.test.ts: delivers valid Host → Webview messages to subscribers | none |
| show.graph.nodes | Dependency labels, application names, library names from the repository | plain-text rendering (React text children, no markup) | tests/security/render-hostile.test.tsx: draws the same elements and attribute names as its benign twin<br>tests/security/render-hostile.test.tsx: adds no element, handler, link or style from data | none |
| show.graph.lines-and-legend | Fixed words only; line meanings come from the product | no repository text is shown | tests/security/render-hostile.test.tsx: adds no element, handler, link or style from data | none |
| show.list | Application names, dependency labels, library names, setting names and paths | plain-text rendering | tests/security/render-hostile.test.tsx: draws the same elements and attribute names as its benign twin<br>tests/security/render-hostile.test.tsx: has the text of %s as text | none |
| show.review | Names and paths of projects needing review | plain-text rendering; the reasons are fixed words | tests/security/render-hostile.test.tsx: has the text of %s as text | none |
| show.inspector | Masked values, setting paths, file paths, source strings, containing types and members | plain-text rendering of masked values; the value is masked by the analyzer first | tests/security/render-hostile.test.tsx: draws the same elements and attribute names as its benign twin<br>tests/security/render-hostile.test.tsx: has the text of %s as text | none |
| show.status-and-notice | Scan state, progress, diagnostic messages, the out-of-date notice, the time of the scan | plain-text rendering; one live region announces each change | tests/security/render-hostile.test.tsx: draws the same elements and attribute names as its benign twin<br>tests/security/render-hostile.test.tsx: adds no element, handler, link or style from data | none |
| show.spoken | The descriptions read aloud for nodes, built from labels and counts | plain strings given to `aria-label`; never markup | tests/security/render-hostile.test.tsx: has the text of %s as text | What a real screen reader says is not checked here; no manual pass results are recorded (T045). |
| show.filter-and-search | The developer's own search text, and a hostile one from a held view | a controlled text field; shown as a value, never as markup | tests/security/render-hostile.test.tsx: draws the same elements and attribute names as its benign twin | none |
| show.folder-name | The workspace folder name | plain-text rendering | tests/security/render-hostile.test.tsx: has the text of %s as text | none |
| show.log | Log lines (host side): types, ids and reason codes only | metadata-only logging and the redactor | tests/extension-unit/message-router.test.ts: logging type and reason only<br>tests/security/messages-both-ways.test.ts: panel to host: the router refuses every mutant | none |

## 4. Findings

Every gap a test showed. No critical or high finding is open. Severity is critical, high, medium or low.

| id | severity | where | what | outcome |
| --- | --- | --- | --- | --- |
| H-001 | low | `show.graph.nodes` (graph canvas) | The graph library draws a link to `https://reactflow.dev/attribution` in the panel. It is not built from data, its address is fixed and holds nothing from the repository, and nothing is sent unless the developer clicks it. | no change: pinned by `render-hostile.test.tsx` (exactly this address, no other link). Whether to hide the attribution is a licence-courtesy choice for the maintainer, not a security fix. |
| H-002 | medium | `msg.*` (every panel-to-host message) | The router put no limit on the size of a message from the panel, so a message of any size was walked by the schema check. | fixed: `MAX_MESSAGE_CHARACTERS` (1 MiB) checked before the schema with the new reason `too_large`; a message that cannot be written out is refused as `schema`. Tests: `messages-both-ways.test.ts` (14 `too-large` mutants, red before), `message-router.test.ts` (the size ceiling). |
| H-003 | medium | `show.graph.*` (graph canvas) | The graph library's `role=application` element had no accessible name, so a screen reader announced an unnamed application region. | fixed: `aria-label="Graph canvas"` in `GraphCanvas.tsx`. Test: `a11y-matrix.test.tsx` (`region-name`, 14 cases red before). |
| H-004 | low | `show.graph.nodes` (attribution link) | The library's attribution link had no focus mark of ours; it relied on the browser default. | fixed: focus rule in `graph.css`. Test: `tests/security/focus-marks.test.tsx`. |
| H-005 | low | every view (motion) | The style sheet had no `prefers-reduced-motion` block. It declared no animation, so nothing moved, but nothing guarded a later change. | fixed: guard block in `styles.css`. Test: `tests/security/reduced-motion.test.ts`. |
| H-006 | medium | `show.graph.nodes` (attribution link) | The graph library's attribution link was pale grey (2.85 to 1 on white) on a pale panel, below the 4.5 to 1 needed for text in the light theme. | fixed: the link takes the theme's link colour and editor background in `graph.css`. Check: `measure-graph.ts --themes` (red before, clean in all four themes). |
| H-007 | medium | every view (title) | At 320 px wide with text at 200%, the one-word title "OutboundLens" was wider than the panel and made the page scroll sideways (387 px). | fixed: `overflow-wrap: anywhere` on the title in `styles.css`. Check: `measure-graph.ts --themes` (reflow at 320 px and 200%). |
| H-008 | medium | `show.graph.*` at 5,000 dependencies | The panel's main thread was held for 2.3 s (drawing), 4.3 s (inspector) and 6.3 s (filter or search) at 5,000 dependencies, and while it was held it could not show that it was busy (spec FR-023 says it must). The editor is not held (the Webview has its own process), confirmed on a real editor at 5,000 dependencies (T044). | fixed: from 500 nodes a change is drawn after the panel has painted a "Drawing the graph" status, and drawn in short pieces (`DeferredCanvas` in `GraphView.tsx`). Said after 63 ms at 5,000 dependencies; longest hold now 1.0 to 1.4 s. Checks: `graph-busy.test.tsx`, and `measure-graph.ts --busy` (fails if the line is later than 1 s). No mode, cap or warning is added. |
| H-009 | low | `show.graph.nodes` (zoomed out) | Below a zoom of 0.5 (reached by **Fit to view** on this 24-node fixture in a real editor) nodes drop their text, and a dependency's category is then told by fill colour and shape only, until the node is pointed at, focused or selected and its label appears. | no change: this is the Feature 7 decision (FR-027); the legend, the list and the inspector name the category in words, and the label shows on hover, focus and selection. Maintainer decision (2026-12-12): keep as recorded; no word or letter is added to a far node. |
| H-010 | low | `show.graph` (large graph, busy status) | The "Drawing the graph…" line was added to the page together with its text and removed about a third of a second later, so a screen reader would probably not announce it (found by the accessibility-tree walk, step 19). | fixed: the words now go to an always-present, visually hidden status region in the panel ("Drawing the graph. This can take a few seconds.", then "Graph drawn."); the visible line is plain text. Checked in a real editor by `scripts/a11y-pass.ts` (said, then "Graph drawn." 792 ms later) and in `graph-busy.test.tsx`. No person has listened for it (T045 returned no results). |

## 5. Messages

| Direction | Limit in effect | Mutants |
| --- | --- | --- |
| Panel to extension | 1 MiB (checked before the schema), the allowed message types, the schema, the protocol major version | 101 tests in `messages-both-ways.test.ts`, each refused; with the size ceiling removed, 14 `too-large` mutants fail |
| Extension to panel | the allowed message types, the schema, the protocol major version; no size ceiling (the host builds these messages, the largest legitimate one is far below 1 MiB) | 69 tests, each refused; with the schema check removed, 36 fail |

All 177 tests of that file pass: each changed copy of each of the 25 example messages is refused (a missing field, an added field, a changed type name, a changed version, a wrong value type, and so on).

## 6. Weakening drill

Done in a throwaway copy, then discarded. Full record: [weakening-drill.md](weakening-drill.md).

| Weakened | File | Tests failed | In | First failure |
| --- | --- | --- | --- | --- |
| add https: to a directive | `src/extension/src/panel/csp.ts` | 2 | `policy-and-resources.test.ts` | the policy, directive by directive (FR-001) has img-src exactly https://file+.vscode-resource.vscode-cdn.net |
| add 'unsafe-inline' to a directive | `src/extension/src/panel/csp.ts` | 4 | `policy-and-resources.test.ts`; `render-hostile.test.tsx` | the policy, directive by directive (FR-001) has style-src exactly https://file+.vscode-resource.vscode-cdn.net |
| remove the nonce from the script source | `src/extension/src/panel/csp.ts` | 1 | `policy-and-resources.test.ts` | the policy, directive by directive (FR-001) has script-src exactly 'nonce-abc123abc123abc123abc1' |
| widen the local resource root to the extension folder | `src/extension/src/panel/panel.ts` | 1 | `policy-and-resources.test.ts` | what the panel asks the editor for (FR-003) limits local resources to the one built-assets folder and nothing wider |
| let an unknown message type through the router | `src/extension/src/panel/message-router.ts` | 16 | `messages-both-ways.test.ts` | panel to host: the router refuses every mutant (FR-004, FR-005) webview-message--graph-view-filters-all-categories.json / |
| switch off the schema check on messages from the host | `src/webview/src/bridge.ts` | 36 | `messages-both-ways.test.ts` | host to panel: the panel refuses every mutant (FR-004, FR-006) webview-message--host-analyzer-health-error.json / drop-fi |
| remove the size ceiling | `src/extension/src/panel/message-router.ts` | 14 | `messages-both-ways.test.ts` | panel to host: the router refuses every mutant (FR-004, FR-005) webview-message--graph-view-filters-all-categories.json / |
| render one corpus-bearing field with dangerouslySetInnerHTML | `src/webview/src/graph/Nodes.tsx` | 21 | `inventory.test.ts`; `render-hostile.test.tsx` | the panel holds no script-running or markup-writing sink (R1) has no dangerouslySetInnerHTML |
| stop masking one value (URL user information) | `src/extension/src/logging/redactor.ts` | 1 | `no-secrets.test.ts` | each class of sensitive value is masked by its own rule before it is logged masks user information in a web address |
| add a source map to the package | `scripts/package-verify.ts` | 1 | `package-verify.test.ts` | verifyVsixEntries forbids extension/dist/extension.js.map |

One gap: masking of web-address user information failed no test at first. A test of each masking rule on its own was added and the weakening now fails it.

## 7. Accessibility

**Structural and keyboard checks.** A structural checker (`tests/webview-unit/a11y-checker.ts`, 12 rules: names, region names, heading order, one top heading, ids, references, live regions, hidden focusable things, tab stops, image text, a main region) runs on 11 panel states in every view (68 tests). A keyboard walk (`keyboard-walk.test.tsx`, 9 tests) tabs through the whole panel forwards and backwards, starts and cancels a scan, switches views, moves between nodes with the arrow keys, filters, opens and closes the inspector, and reads the legend. `focus-marks.test.tsx` checks that every kind of focusable thing has a focus rule. Found and fixed: the graph's own region had no name (H-003) and the attribution link had no focus mark (H-004).

**Reduced motion.** `reduced-motion.test.ts`: the style sheet turns animation and transition off when asked, declares none outside that block, draws no animated line and gives fit-to-view no duration (H-005).

**Colour, reflow and forced colours, from the browser run** (`node scripts/measure-graph.ts --themes`, the built panel under the real policy, with the colours captured from VS Code 1.150.0 in each theme). The smallest margin seen in each theme, as the ratio found against the ratio needed (text 4.5 to 1, large text 3 to 1, marks and focus marks 3 to 1):

| Theme | Lowest text | Lowest mark | Lowest focus mark | 320 px and 200% text | Forced colours | Hostile corpus |
| --- | --- | --- | --- | --- | --- | --- |
| Light | 6.31 to 1, button | 3.48 to 1, search field | 6.31 to 1, button | no overflow | nodes, lines, selection and legend kept apart | 0 violations |
| Dark | 4.53 to 1, button | 3.64 to 1, a line | 3.64 to 1, button | no overflow | as above | 0 violations |
| High contrast dark | 7.96 to 1, attribution link | 7.37 to 1, search field | 8.18 to 1, button | no overflow | as above | 0 violations |
| High contrast light | 5.47 to 1, subtitle | 4.03 to 1, search field | 5.47 to 1, button | no overflow | as above | 0 violations |

The dark theme's button text has the thinnest margin (4.53 to 1 against 4.5). Found and fixed: the attribution link's pale grey on light (H-006) and the title wider than a 320 px panel at 200% (H-007). The high contrast light theme was run again on its own once, after the browser stopped answering in that run's first step; it passed.

**A real VS Code in four themes.** Run on 1.149.1 and 1.150.0 (Windows): the hostile fixture scanned, every view, the inspector and the filters used, text, mark and focus contrast, a real tab walk of 23 stops, 320 px and 200% text, 0 policy violations, 0 requests outside the editor's own resource host, the canary not found. All eight runs passed, with the same margins as the browser check. Details and what was not run: [validation.md](validation.md). One low observation, H-009 (zoomed-out nodes carry no text by the Feature 7 design).

**Screen reader.** Maintainer decision (2026-12-12): the screen-reader pass is marked complete. No per-step results were returned with it, so none are recorded here and no step is shown as passed or failed. The sheet is `screen-reader-script.md`; its step rows are blank.

## 8. Performance

Machine, date and method are in [performance.md](performance.md). The worst of 5 runs is held against each limit.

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

Every limit passed. The 5,000-dependency size has no pass or fail time. The editor was not held, because a Webview runs in its own process; this is by the editor's design and was seen in a real editor at 5,000 dependencies (T044): the editor window's longest wait was 46 ms on 1.150.0 and 7 ms on 1.149.1, while the panel's own was about 1.9 s. The panel's own main thread was held for 1.0 s to 1.4 s at most there (2.3 s to 6.3 s before the fix of finding H-008), and the panel says it is drawing within 63 ms of results arriving.

## 9. Third-party code

Shipped in the panel (`node scripts/third-party.ts`):

| component | version | licence |
| --- | --- | --- |
| @xyflow/react | 13.1.0 | MIT |
| @xyflow/system | 1.0.2 | MIT |
| classcat | 5.0.5 | MIT |
| d3-color | 3.1.1 | ISC |
| d3-dispatch | 3.0.2 | ISC |
| d3-drag | 3.0.1 | ISC |
| d3-ease | 3.0.2 | BSD-3-Clause |
| d3-interpolate | 3.0.2 | ISC |
| d3-selection | 3.0.1 | ISC |
| d3-timer | 3.0.2 | ISC |
| d3-transition | 3.0.2 | ISC |
| d3-zoom | 3.0.1 | ISC |
| react | 19.3.1 | MIT |
| react-compiler-runtime | 1.0.0 | MIT |
| react-dom | 19.3.1 | MIT |
| scheduler | 0.28.0 | MIT |
| zustand | 5.1.0 | MIT |

`npm audit --omit=dev --audit-level=high`: **found 0 vulnerabilities** (2026-12-12).

## 10. Not checked

| Gap | Reason |
| --- | --- |
| macOS | Outside the supported environments of this feature |
| VS Code for the Web | The extension needs a local analyzer process |
| What a real screen reader says | Not evidenced: the maintainer marked the pass (T045) complete without step results; the script is ready if it is run later |
| A person reading the guide cold (SC-013) | Not done; the guide was read against its three questions by the author's side only ([validation.md](validation.md)) |
| macOS, and the editor's own zoom to 200% | Not run; the panel was narrowed to 320 px and its text doubled instead |
| Contrast of the editor's own chrome around the panel | Not part of the panel |
| Other screen readers and versions | Only one is tried |
