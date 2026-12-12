# Research: Webview Security, Accessibility and Performance Hardening

Each decision is stated, then why, then what else was weighed. Facts about the code were read from the repository on 2026-12-12.

## R1 — How to audit, and how to keep the audit true

**Decision**: Build the audit as data in the test suite, not only as prose. `tests/security/inventory.test.ts` holds two lists: every message kind (read from the `title` of each entry in `webview-message.schema.json`; twelve today) and every place untrusted text is shown (the views, the inspector, the status and notice lines, the spoken descriptions, the filter and search text, the folder name, the log). Each entry names the test that proves it. The test fails if a message kind in the schema has no entry, and a static scan of `src/webview/src` fails if it finds a script-running or markup-writing sink (`dangerouslySetInnerHTML`, `innerHTML`, `outerHTML`, `insertAdjacentHTML`, `document.write`, `eval`, `new Function`, string timers, `window.open`, assigning `location`). The report (R11) is written from these lists.

**Why**: A report that is only prose goes stale the first time a message or view is added. A test that reads the schema cannot. The first read of the code found no such sink in `src/webview/src`, so the scan starts clean and stays clean.

**Alternatives**: A lint rule only (rejected as the only control: it checks the Webview, not the message list, and a disabled rule hides a gap; it is added as well, see R2). A manual audit only (rejected: the spec asks that gaps stay closed, FR-024).

## R2 — Hostile strings, and where they are pushed

**Decision**: One corpus in `tests/security/hostile-corpus.ts`: script and image tags with event handlers, quote-breaking attribute text, script and data addresses, template and placeholder syntax, names that match object internals (`__proto__`, `constructor`, `toString`), strings with direction-changing and zero-width characters, line breaks, 10,000 characters, and the planted canary. The same corpus is pushed through every field of generated results (names, addresses, evidence paths, diagnostics, application names, folder names) into every view and into the spoken descriptions. The assertions are structural, not visual: no element is created that the product did not draw (the set of tag names and attributes in the rendered tree equals the set from a benign fixture of the same shape), no `script`, `img`, `a`, `iframe` or `style` element appears from data, no attribute holds data except those the product sets as text, no `on*` attribute appears. In the browser harness the same corpus is loaded into the real built panel under the real policy and the policy violation list must be empty and no corpus script runs (a flag the corpus itself would set).

Where a long string is shortened or kept from breaking the layout, the full original must remain available (FR-009); the test checks the full text is present as text or in the name read aloud.

ESLint gains `no-eval`, `no-implied-eval`, `no-new-func` and `react/no-danger`-equivalent restricted syntax for `dangerouslySetInnerHTML` and the `innerHTML` family, so the static scan has a second line of defence in the normal checks.

**Why**: React writes data as text, which is why no sink was found; the test protects that against the next change. Structural assertions fail for the right reason on any view.

**Alternatives**: Visual snapshot comparison (rejected: brittle and hides which control failed). Sanitising strings on the way in (rejected: it changes evidence; the product shows text as text instead).

## R3 — Messages in both directions

**Decision**: The router (`message-router.ts`) already refuses unknown types, wrong shapes and wrong versions, logs a sanitised type and a reason code, and never echoes the payload. The Webview checks every incoming message against the same schema (`bridge.ts`). Two gaps:

1. **No size ceiling** on a message from the panel. A ceiling of 1 MiB of serialised text is added in the router before schema checking, with a new rejection reason `too_large`. It matches the existing limit of one line from the analyzer. The largest valid message from the panel today (a saved view with the most moved nodes the schema allows, 5,000) is far below it. Messages from the host to the panel carry results and are produced by the trusted host after the analyzer's own limits, so no ceiling is added there; the larger-repository measurement (R8) shows what they cost.
2. **Stale, repeated and out-of-order messages**: tests send results for a scan that is no longer current, open-source for an id that is not held, saved views that refer to nothing, and floods of the same valid message, and assert nothing is half applied.

The mutation tests are generated: for every file in `src/contracts/examples/valid/`, create mutants (drop each required field, add an unknown field, change each field's type, push each string field to 10 times its limit, change the version, change the type) and assert every mutant is refused by the router (panel to host) or by the Webview's checker (host to panel), with no handler called and no state changed. The invalid examples for panel messages that are already in `src/contracts/examples/invalid/` are run through both sides as well.

**Why**: The controls exist; the gap is that the suite has not been pointed at all of them at once. Generating mutants from the valid examples means a new message gets mutation coverage by adding its example.

**Alternatives**: Property-based fuzzing with a new library (rejected: a new dependency for what a loop over the examples already does). A ceiling at the byte level of the browser's message port (rejected: the host cannot see it).

## R4 — The policy, the resource roots and the package

**Decision**: Keep the policy as it is (default none; script by nonce; style, image and font from the product's own files; no frames, forms or base). Pin it exactly in a test that compares each directive and fails on any added source. In the browser harness (R8), load the built panel under the same policy and fail on any violation report. Pin `localResourceRoots` to the single built-assets folder and test that a path outside it is not served (the new test lists what is in the root of the packaged extension and fails if anything beyond `main.js`, `main.css` and the legal file is there; the development build also holds source maps, which are not shipped). The packaging check (`package-verify.ts`) already refuses forbidden content; a new case asserts no source map and no source file is in the extension package.

**Why**: Everything required is already true, which is why the work is to pin it. The first read of `csp.ts`, `panel.ts` and the package output confirmed it.

**Alternatives**: Adding `require-trusted-types-for` (rejected: it would be a new control, not part of the Notion requirements, and the editor's webview host controls the document; it is noted as a possible later hardening in the report).

## R5 — Secrets across everything produced

**Decision**: One helper collects everything a run produces: every message sent in either direction (captured at the router and at the panel's `postMessage`), the whole log, every status and diagnostic text, the remembered view, the held results as sent, and error text from forced failures. `no-secrets.test.ts` plants canaries (the existing `OUTBOUNDLENS_CANARY_*` values plus new ones in connection strings, source literals, file names and diagnostics), runs success, failure, cancel, retry and change-during-scan, and searches the collected text for each canary and for every run of eight or more characters inside it, so partial leaks are caught. The existing end-to-end test (Feature 8) is kept and the new helper is used in it as well.

**Why**: Searching only for a whole canary misses a value that was cut in half by truncation. Searching for pieces is cheap and catches it.

**Alternatives**: Searching the log only (rejected: the spec covers messages, state and error text as well).

## R6 — Accessibility checks, with no new dependency

**Decision**: Do not add the usual automated accessibility checker (`axe-core`). Its licence (MPL-2.0) is not on the repository's allow-list (MIT, Apache-2.0, BSD, ISC and similar), and Feature 5 took the same position on ELK.js. Instead:

1. **Structure, in the unit environment.** A small in-repo checker (`tests/webview-unit/a11y-matrix.test.tsx` with a helper) walks the rendered tree of every view crossed with every state (empty, scanning, complete, partial, failed, cancelled, out of date, filtered to nothing) and asserts: every control has an accessible name and a role from a fixed list; every region and list has a name; headings do not skip levels; ids are unique; every `aria-*` reference points to an element that exists; exactly one live region announces each change, once; focus is on a named element after each state change that could lose it. These are the checks the spec's FR-015 and FR-016 describe.
2. **Keyboard, in the unit environment.** A walk with Testing Library's user-event over the workflows in FR-014: every step reachable by Tab and arrows, in a logical order, with no trap (Escape or Tab always leaves), and the focused element always has a visible focus style in the stylesheet.
3. **Contrast and reflow, in a real browser.** Four sets of theme values (light, dark, high-contrast dark, high-contrast light) are captured once from a running VS Code through its debugging port (the method used in Feature 8) and saved as JSON in `tests/fixtures/themes/`. The measuring script applies each set to the built panel, computes the contrast of every text and mark from the computed styles with the WCAG formula, and checks the 320 px and 200% text cases for overflow. Failures list the element and the pair of colours.
4. **By hand.** The maintainer's pass with a real screen reader (R12), and a check in real VS Code in the four themes as in Feature 8.

**Why**: The structural and keyboard checks catch the failures an automated tool usually catches, with no licence question; contrast needs real layout and computed colours, which only a browser gives.

**Alternatives**: `axe-core` with a documented licence exception (rejected: an exception for a test-only tool when the same checks are small to write; it can be revisited by the maintainer). Pa11y or Lighthouse (rejected: heavier, new dependencies, and they do not know VS Code's theme variables).

## R7 — Reduced motion and forced colours

**Decision**: The product's own stylesheet has no animation or transition and the graph's fit-to-view has no duration. The graph library's stylesheet has one animation (a moving dash on edges marked animated), which the product does not use. Add a `prefers-reduced-motion: reduce` block that sets `animation: none` and `transition: none` on everything as a guard, and a test that finds no applied animation or transition in any view when reduced motion is requested and none from the product when it is not. For forced colours, the browser harness emulates forced-colours mode and checks that nodes, lines, selection and the legend remain distinguishable by border style, line style and text, not fill colour (FR-017, user story 5 scenario 5).

**Why**: A guard costs three lines and makes FR-018 true even if a later change adds motion.

**Alternatives**: Doing nothing because nothing animates (rejected: the requirement is a property that must stay true).

## R8 — Performance limits and the check

**Decision**: Extend `scripts/measure-graph.ts`. It already serves the built panel under the product's policy and drives a Chromium-based browser. Add the small size (about 20 nodes), keep 200 nodes and 1,000 dependencies, add a 5,000-dependency stress run (recorded, no graph limit), time `validateWebviewMessage` on the results message of each size on both sides, and add a `--check` mode that exits non-zero if the longest of the repeated runs (five, as now) exceeds a limit in SC-007 to SC-009. The limits are written once, in the script, with a comment naming the success criteria. The baseline from Features 5 and 7 is the headroom evidence: the large graph appeared in 195 to 226 ms and interactions took 22 to 134 ms against limits of 2 s and 500 ms.

The check is run by hand and at release by the maintainer, and recorded; it is not made a required CI job, because shared runners vary and a headless browser on them would fail for reasons unrelated to the change. The limits' wide headroom is chosen so a slower machine still passes.

**Why**: The script exists and is trusted; the limits need only be final and enforced where the machine is known.

**Alternatives**: A required CI performance job (rejected for flakiness; revisited if the check proves stable). Unit-level timing in jsdom (rejected: layout and drawing are what is measured).

## R9 — The declared minimum VS Code version

**Decision**: `.vscode-test.mjs` reads the VS Code version from an environment variable (default `stable`, as now). CI gains a second editor run named `editor-minimum` that sets it to `1.149.0` and runs the integration, navigation and end-to-end suites, on Ubuntu and Windows. The lifecycle suite runs on stable only (it is long and does not depend on version-specific behaviour). The `engines` field and the minimum named in the user guide are tied together by a small test that reads `package.json`.

**Why**: The declared minimum is otherwise never exercised (FR-029). Fixing the version by variable changes no test.

**Alternatives**: Running every suite at both versions (rejected: it doubles CI time for little extra coverage). Running at the minimum on one operating system only (rejected: the spec names both).

## R10 — Third-party components and vulnerabilities

**Decision**: A script `scripts/third-party.ts` reads the bundled legal file and each package's `package.json` and prints a table of every component shipped in the panel (name, version, licence). `npm audit --omit=dev --audit-level=high` is run and its result recorded. Both are written into the report. A critical or high finding is fixed or recorded as an exception (FR-026); the dependency review job already blocks disallowed licences on every pull request.

**Why**: The list is reproducible and does not need a new dependency; `npm audit` is part of npm.

**Alternatives**: A software bill of materials in a standard format with a new tool (rejected as more than the spec asks; noted as an option for release work in Feature 10).

## R11 — The security suite, the weakening drill and the report

**Decision**: The suite is the `security` Vitest project plus the end-to-end cases, and runs with `npm test`, so it is part of the required CI. The claim that it fails when a control is weakened (SC-010) is shown by a drill, run once and recorded: in a throwaway working copy, weaken each control in turn (allow a remote script source; remove the nonce; let an unknown message type through; turn off schema checking on one direction; render one string as markup; stop masking one field) and record which test fails. The same weaknesses are asserted structurally in the normal tests where that is cheap (the policy is compared directive by directive; the router test calls it with an unknown type). The report follows `contracts/hardening-report.md` and is written from the inventory lists and the recorded results.

**Why**: A suite that has never been seen to fail proves little. A drill is the honest test.

**Alternatives**: Automated mutation testing (rejected: a new tool and slow for a result needed once).

## R12 — The maintainer's screen-reader pass

**Decision**: Prepare, in this feature, `evidence/screen-reader-script.md`: the setup (screen reader and version, VS Code version, theme), then numbered steps over the workflows in FR-014 and the states in FR-015, each with what should be heard and a blank for what was heard and a pass or fail. The maintainer runs it on Windows with NVDA (or another screen reader they name); the results are recorded in the report, and each failure is fixed or recorded as an exception. The results sheet is part of the report's contract. The feature is not signed off until the sheet is returned.

**Why**: The spec decided the maintainer runs it (Clarifications 2026-12-12). The script makes the pass comparable and repeatable.

**Alternatives**: A pass by an assistant using the accessibility tree (rejected by the maintainer's decision; the closest automated checks are R6).
