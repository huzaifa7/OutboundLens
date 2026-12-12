# ADR 0010: Webview security, accessibility and performance hardening

- **Status:** Accepted
- **Date:** 2026-12-12
- **Feature:** F9, Webview security, accessibility and performance hardening ([plan](../../specs/010-webview-hardening/plan.md))

## Context

Features 4 to 8 built the panel. Feature 9 does not add to what it shows; it makes the panel safe to show text from a hostile repository, usable without a mouse and with a screen reader, readable in every theme, and fast enough on a large repository, and it leaves one place to judge a release from. The product's rules (constitution principle III and the audit of the earlier panels) say a security control is never weakened to make something else pass.

## Decision

- **The audit is data, and tests check it against the code.** `tests/security/audit-records.ts` has one record for each kind of message and each place text from the repository is shown, with what it carries, who controls it, how it is made safe, and which test proves it. `inventory.test.ts` fails when a message title in the schema, or a file under the panel's source, has no record, or when a record names a test that does not exist. A new message or a new view cannot be added without the audit noticing.
- **A hostile corpus, run through every view.** Twelve strings (a script tag, an event handler, a quote break, a script address, a placeholder, internals such as `__proto__`, right-to-left and zero-width characters, a line break, a very long string, style injection and a planted canary secret) are put into every field of generated results, beside a benign twin of the same shape. A view passes when it draws the same elements and attribute names for both, adds no handler, link or style, and the real policy reports no violation. A real-browser run (`measure-graph.ts --hostile`) and an editor test repeat this under the real policy.
- **A size ceiling of 1 MiB on messages from the panel, and none on messages from the host.** The router checks the length before the schema, so an oversized message costs one length check. The extension builds the host messages itself, and the largest legitimate one (5,000 dependencies) is far below the ceiling, so a ceiling there would only add a way to fail. A message that cannot be written out is refused as a schema failure. This closed finding H-002.
- **No `axe-core`; a structural checker in its place.** `axe-core` is MPL-2.0, which is not on the licence allow-list (the same reasoning as ELK.js in [ADR 0006](0006-dependency-graph.md)). `tests/webview-unit/a11y-checker.ts` checks names, the region and heading structure, one live region at a time, ids and references, and hidden focusable things, for every state of every view. It does not replace a person: it cannot say what a screen reader reads.
- **Colour and speed are measured in a browser, by hand.** `scripts/measure-graph.ts --check` serves the built panel under the real policy, applies the values captured from a real VS Code in each of the four themes (`tests/fixtures/themes`, written by `scripts/capture-themes.ts`), and measures contrast from computed styles, focus marks, reflow at 320 px and 200% text, forced colours, the hostile corpus and the performance limits. It is run by hand and recorded, not a required CI job: it needs a Chromium-based browser and a quiet machine, and a timing on a shared runner would fail for reasons that are not the panel's. The limits are held to the worst of five runs.
- **The minimum VS Code version is exercised in CI.** `ci.yml` has an `editor-minimum` job that runs the integration, navigation and end-to-end editor suites on the `engines.vscode` floor (1.149.0), on Linux and Windows. It counts toward the existing `ci-required` check, so the ruleset does not change. `minimum-version.test.ts` fails if the workflow's version and `engines.vscode` differ.
- **The weakening drill proves the suite can fail.** A throwaway copy of the repository is weakened one control at a time (the policy, the resource root, the router and panel checks, the size ceiling, markup injection, masking, the package contents), and the security suite must fail each time. A control for which nothing failed gets a test. The result is in the evidence folder.
- **A person runs a screen reader once.** The steps are in `evidence/screen-reader-script.md`; the maintainer runs them and the result goes in the report. Failures are fixed or recorded as exceptions.
- **The panel's own folder holds only its built files.** `package:verify` refuses anything but `main.js`, `main.css` and `main.js.LEGAL.txt` there, so a source map or a stray file is never served.
- **A larger repository is measured, not capped.** At 5,000 dependencies the figures are recorded and no mode, cap or warning is added; from 500 nodes the panel paints a "Drawing the graph" status before it draws and draws in short pieces (finding H-008), and says it, then "Graph drawn.", in a status region that is always on the page so a screen reader announces it (finding H-010), and `measure-graph.ts --busy` fails if the status comes later than 1 s.

## Consequences

- No new dependency, no network use, and the content security policy is unchanged. Four style fixes and one accessible name came out of the checks (findings H-003 to H-007).
- The security suite is a vitest project (`npm run test:security`, part of `npm test`). It uses a fake `vscode` module so the panel's own code runs in unit tests.
- The performance and colour checks depend on a person running them before a release and keeping `evidence/` current.
- Contrast is judged from computed styles for the panel's own text and marks. The editor's own chrome and colours the editor adds around a Webview are not part of it.
- macOS and the web editor are not verified.
