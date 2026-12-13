# Validation record

## Run

| Check | When | Result |
| --- | --- | --- |
| Baseline before any change: `npm ci`, `npm run build`, every test project | 2026-12-13, Windows | All green. `webview-unit` had 21 five-second timeouts inside `npm test` under load and passed 883 of 883 alone |
| Picture review (T043): `npm run release:media`, then each of the four pictures opened and read | 2026-12-13, Windows, by Claude | Each shows only the editor area: no title bar, path, account name or other file. Every address ends `.example`, project names are the sample's, and the credentials shown are masked. The first inspector picture had a floating label over a node; it was remade with the pointer moved away. A person has not yet looked at them (FR-021 asks for one) |

## Final checks (T067 to T070)

On 2026-12-13, Windows 11, on the uncommitted tree.

| Check | Result |
| --- | --- |
| `npm run check` (format, lint, types, contract freshness) | Passed |
| `npm test`, scripts-unit | 622 of 622 |
| extension-unit | 552 of 552 |
| webview-unit | 883 of 883 |
| security | 328 of 328 |
| analyzer-unit, analyzer-integration | Passed, 0 failed |
| extension-integration | 12 of 12 |
| extension-e2e | 11 of 12 in the full run; 12 of 12 alone after the test's cleanup was made to retry (finding R-010) |
| `npm run build`, `package`, `package:verify` | Passed: 21 entries, 4,199,204 bytes, nothing forbidden, no machine path |
| `npm run release:manifest` | Needs `--allow-dirty` here; written with revision `local` |
| `npm run release:check` | One failure, expected: the register is not signed (T064) |
| `npm run release:install` on 1.149.1 and 1.150.0 | 27 of 27 on each |
| `node scripts/editor-pass.ts`, four themes, on 1.149.1 and 1.150.0 | No policy violation, no request outside the editor, no console error; keyboard walk through the panel in all eight (after finding R-009). Thinnest text 4.53 to 1, mark 3.48, focus 3.64, all above the minimum |
| New runtime dependency or change to the content policy (FR-028) | None: no file under `src/extension/src/panel/` changed, and no package was added to a `dependencies` list |

### Security and dependencies

| What | Result |
| --- | --- |
| `npm audit --omit=dev --audit-level=high` | 0 vulnerabilities |
| `npm audit` (with development tools) | One low advisory, GHSA-73rr-hh4g-fpgx in `diff`, already an approved exception (Feature 0); nothing high or critical |
| `dotnet list package --vulnerable --include-transitive` | No vulnerable package |
| Open Dependabot, code-scanning and secret-scanning alerts (`gh api`, read-only; these describe `main`, not this branch) | 0, 0, 0 |

## Marketplace publisher

On 2026-12-13 the maintainer gave their publisher: <https://marketplace.visualstudio.com/publishers/huzaifa-dev>. That page answered 200, and a made-up publisher name answered 404. That the publisher belongs to the maintainer is their statement; it cannot be seen from the repository.

## Repository settings

Read on 2026-12-13 with `gh api` (read-only):

| What | Result |
| --- | --- |
| `repos/huzaifa7/OutboundLens`, visibility | `public` |
| `repos/huzaifa7/OutboundLens/private-vulnerability-reporting` | `{"enabled":true}` |
| `repos/huzaifa7/OutboundLens/labels` | `question` exists; `defect`, `limitation` and `request` do not yet |

## Not run

- `release:install --no-network` (T052): it needs Linux. The option, its refusal on Windows and the restart inside a network namespace are unit-tested; the run itself has never happened and is left to the release-candidate workflow (T073). T052 stays open until then.

## Why

## Newcomer quick start

**Not yet run (T046, spec SC-005). Do not fill this in without a person doing it.**

Who qualifies: someone who has not used the product or read its documentation or code, and is not the maintainer.

Steps:

1. Give the person a clean install of the built package (an empty profile) and the listing page, `src/extension/README.md`. Say nothing else.
2. Start the stopwatch when they start reading.
3. They follow "Quick start" on `samples/shop-demo`.
4. Stop the stopwatch when they have the graph on screen and have opened an evidence line from the inspector.
5. Over 10 minutes, or stopping before the end, means the page or the product is fixed, or a known issue records it.

| Field | Value |
| --- | --- |
| Who (a role is enough) | |
| Date | |
| Minutes | |
| Where they stopped or hesitated | |
| Result | |
