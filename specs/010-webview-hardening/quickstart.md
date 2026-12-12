# Quickstart: validating Feature 9

How to run and judge everything. Details of what each check must prove are in [contracts/security-suite.md](contracts/security-suite.md); the limits are in the [spec](spec.md) (SC-001 to SC-013).

## Prerequisites

- Node and the .NET 10 SDK as for the rest of the repository; `npm ci` has been run.
- A Chromium-based browser (Edge or Chrome) for the browser checks; set `OUTBOUNDLENS_BROWSER` if it is not found.
- For the screen-reader pass: Windows with NVDA, or another screen reader you name.

## Automated, in the normal checks

```text
npm run check          # format, lint (now with the sink rules), types, contracts
npm test               # everything, including the security suite and the accessibility matrix
```

The security suite alone: `npx vitest run --project security`. The accessibility matrix alone: `npx vitest run --project webview-unit tests/webview-unit/a11y-matrix.test.tsx`.

Expected: all pass. The two long editor suites run as before.

## Performance and contrast, by hand or at release

```text
npm run build
node scripts/measure-graph.ts --check
```

Expected: exit 0, with the table of small, medium, large and 5,000-dependency figures and a line per theme for contrast and reflow. A figure over a limit in SC-007 to SC-009 or a contrast under SC-006 exits non-zero and names the element. Copy the printed table, with the machine line, into the report.

## Minimum and current VS Code versions

```text
set OUTBOUNDLENS_VSCODE_VERSION=1.149.0     (PowerShell: $env:OUTBOUNDLENS_VSCODE_VERSION = '1.149.0')
npm run test:extension-integration
npm run test:extension-e2e
```

Expected: pass on the minimum, as CI's `editor-minimum` job does on Windows and Linux; leave the variable unset for the current stable version.

## The weakening drill (once, then recorded)

In a throwaway copy of the repository, weaken each control in the table in the security-suite contract, run `npx vitest run --project security`, and write down which test failed. Expected: every weakening fails at least one test. Record the table in the report, then discard the copy.

## Third-party components

```text
node scripts/third-party.ts
npm audit --omit=dev --audit-level=high
```

Expected: a table of every shipped component with version and licence, and no critical or high advisory (or each one fixed or recorded as an exception). Copy both into the report.

## By hand in real VS Code, in the four themes

Light, dark, high-contrast dark and high-contrast light, as in Feature 8: scan the hostile fixture and a canary fixture, use each view, the inspector and the filters, and check contrast, focus marks, 320 px and 200% text. Record in `evidence/validation.md`.

```sh
node scripts/editor-pass.ts                    # four themes, the newest VS Code in .vscode-test
node scripts/editor-pass.ts --version=1.149.1  # the minimum build
node scripts/editor-pass.ts --large            # 5,000 dependencies: does the editor stall?
```

It drives the real editor and the real extension through the debugging port and prints what it saw. The one thing it cannot do is read the guide as a newcomer: have a person who does not know the product say back what it protects, that it sends nothing out and how to use it by keyboard.

## The screen-reader pass (the maintainer)

Follow `evidence/screen-reader-script.md` step by step with the screen reader running, and fill in what was heard and pass or fail beside each step. Return the sheet; anything that read wrongly is fixed or recorded as an exception, then the affected steps are repeated.

## Done when

The report's verdict lines are all pass or pass with recorded exceptions, the sheet is returned and resolved, and `npm run check` and `npm test` pass on this branch.
