# Weakening drill

Run on 2026-12-12 in a throwaway copy of the repository (the working tree without `.git`, `.vscode-test` and build folders, sharing `node_modules`). Each control below was weakened in turn, the suite was run (`npx vitest run --project security`; for the package item `--project scripts-unit`), and the file was put back. The copy was then discarded. Nothing in the real repository was weakened. A control for which nothing fails is a gap (contract: `contracts/security-suite.md`).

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

## The one gap, and what was done

The first run of the "stop masking" weakening (URL user information) **failed nothing**: the existing no-secrets test gives the planted secrets to the redactor as environment values, and that rule masks them wherever they appear, so it hid the failure of the other rules.

A test was added: `tests/security/no-secrets.test.ts` > "each class of sensitive value is masked by its own rule before it is logged" (six classes, each logged without environment values). The weakening was run again and that test failed (1 failure, the user-information class). The six tests pass on the real code.

## Notes

- The markup-injection weakening was caught by two kinds of test: the static scan (`inventory.test.ts`, no `dangerouslySetInnerHTML`) and the hostile render tests.
- The weakening of the package contents was caught by the package-verify unit test; the packaging command itself (`npm run package:verify`) is run in T043.
