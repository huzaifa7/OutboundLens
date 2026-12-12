# Contract: the security suite

The suite is the `security` test project (`tests/security/`) plus the end-to-end cases named below. It runs with `npm test`, so it runs in the required CI checks and a failure blocks a change (spec FR-024, SC-010).

## What each control's tests must prove

| Control | Test must prove | Where |
| --- | --- | --- |
| Policy (FR-001) | Each directive equals the expected value exactly; no source beyond the product's own files, the nonce and `none`; a directive added or loosened fails | `policy-and-resources.test.ts` |
| Resource roots (FR-003) | The panel's local resource root is the one built-assets folder; a path outside it is not served | `policy-and-resources.test.ts`, end-to-end |
| Packaged files (spec user story 2, scenario 5) | The package holds the built panel files only: no source map, no source | `policy-and-resources.test.ts`, `package-verify.ts` |
| No violations (SC-003) | A full scan and use of every view, in the browser harness under the real policy, produces zero violation reports | `scripts/measure-graph.ts --check`, end-to-end |
| Messages, panel to host (FR-004 to FR-006) | Every message mutant is refused with the right reason; none calls a handler; the log line holds type and reason only; a message over the size ceiling is refused with `too_large` | `messages-both-ways.test.ts` |
| Messages, host to panel (FR-004, FR-006) | Every message mutant is refused by the panel's checker; the panel keeps what it showed; stale, repeated and out-of-order messages cannot corrupt it | `messages-both-ways.test.ts`, `bridge.test.ts` |
| Plain-text rendering (FR-007 to FR-009) | Every corpus string in every field of every view, the inspector, the status and notice lines and the spoken text creates no element, attribute, link or style from data and runs nothing; the full original stays available where a string is shortened | `render-hostile.test.tsx` |
| Static sinks (R1) | No script-running or markup-writing sink in `src/webview/src` | `inventory.test.ts`, lint |
| Secrets (FR-010 to FR-012) | No canary, and no run of eight or more characters inside one, in anything shown, sent, logged, held or written, across success, failure, cancel, retry and change during a scan | `no-secrets.test.ts`, end-to-end |
| The inventory (FR-025) | Every message title in the schema and every listed text sink has an audit record with at least one test | `inventory.test.ts` |

## The weakening drill (SC-010)

Run once in a throwaway working copy, and recorded in the report. Weaken each control below in turn, run the suite, and record which test failed. A control for which nothing fails is a gap and is fixed by adding the missing test.

| Weaken | Expected to fail |
| --- | --- |
| Add `https:` or `'unsafe-inline'` to a directive | The policy test |
| Remove the nonce from the script source | The policy test |
| Widen the local resource root to the extension folder | The resource-root test |
| Let an unknown message type through the router | The router mutants |
| Switch off the schema check on messages from the host | The panel-side mutants |
| Remove the size ceiling | The `too_large` mutant |
| Render one corpus-bearing field with `dangerouslySetInnerHTML` | The hostile-render test and the static scan |
| Stop masking one value | The no-secrets test |
| Add a source map to the package | The package test |

## Rules

- A control is never weakened to make another test pass (Constitution III).
- A test that needs a weaker policy to work is a failing test, not a reason to change the policy (spec FR-002).
- The corpus and the canary values are the only hostile and secret strings the suite uses.
