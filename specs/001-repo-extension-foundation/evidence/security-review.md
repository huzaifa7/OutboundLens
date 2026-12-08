# Security review (T093, constitution VI)

Reviewed on 2026-12-08 against `main` at `48d8d05`, plus the fixes on `f0-polish` noted below.

## Alerts

| Source                  | Open alerts                          | How checked                                             |
| ----------------------- | ------------------------------------ | ------------------------------------------------------- |
| Secret scanning         | 0                                    | `gh api repos/{owner}/{repo}/secret-scanning/alerts`    |
| Push protection         | Enabled; no blocked pushes recorded  | `npm run verify:github` (see success-criteria.md)       |
| CodeQL (code scanning)  | 0 open, 0 ever raised                | `gh api repos/{owner}/{repo}/code-scanning/alerts`      |
| Dependabot              | 4 medium, all fixed on `f0-polish`   | `gh api repos/{owner}/{repo}/dependabot/alerts`         |
| Dependency Review       | Every run passed (8 runs)            | Actions run history                                     |

### Dependabot alerts fixed

All four alerts are in development-only, transitive packages that never ship in the VSIX:

| Alert | Package     | Advisory            | Pulled in by                            |
| ----- | ----------- | ------------------- | --------------------------------------- |
| #2    | `minimatch` | GHSA-g3hv-75wg-m249 | `mocha`, `@vscode/test-cli`, `@vscode/vsce` |
| #4    | `glob`      | GHSA-qxr8-q827-836c | `@vscode/test-cli`, `c8`                |
| #5    | `minimatch` | GHSA-c859-jr93-m5j4 | as #2                                   |
| #6    | `glob`      | GHSA-c6wh-w8c3-cv3g | `@vscode/test-cli`, `c8`, `mocha`       |

Dependabot's own security-update runs for both packages failed, because the fixed versions are outside the ranges those tools declare. Root `overrides` now pin `glob` to ^14.0.9 and `minimatch` to ^11.0.12. With the pins in place, these all pass:

- the unit suites (456 tests);
- both editor suites;
- `npm run check`;
- packaging, with the package verification passing.

The alerts should close once the change reaches `main`. `docs/dependencies.md` records the pins. Its advisory notes had been on the `typescript` and `@types/node` rows instead of `mocha` and `@vscode/test-cli`; that's now corrected.

## Proposed exception (needs maintainer approval)

| Field       | Value                                                                                                                                                                                                                                       |
| ----------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Advisory    | GHSA-73rr-hh4g-fpgx, low: denial of service in `diff` (jsdiff) `parsePatch` and `applyPatch`                                                                                                                                                 |
| Where       | `diff` 7.0.0, through `mocha` 11.8.0, which `@vscode/test-cli` uses. `npm audit` reports it; it is not an open Dependabot alert.                                                                                                            |
| Risk        | Negligible. Test-only and never shipped. mocha uses `diff` only to render assertion diffs of the project's own test values, and never parses untrusted patches.                                                                              |
| Mitigation  | The `dependency-review` gate still fails on high and critical advisories. The fix is mocha 12, which `@vscode/test-cli` 0.0.15 does not support yet. Overriding `diff` to 8.x was rejected, because it would change mocha's failure output, which passing tests never exercise. |
| Owner       | The repository maintainer                                                                                                                                                                                                                   |
| Review date | 2027-03-08, or sooner if `@vscode/test-cli` supports mocha 12                                                                                                                                                                               |
| Status      | **Proposed.** Not approved yet.                                                                                                                                                                                                             |

## CSP (FR-024)

`src/extension/src/panel/csp.ts` builds:

```text
default-src 'none'; script-src 'nonce-<24 random bytes>'; style-src <cspSource>; img-src <cspSource>; font-src <cspSource>; base-uri 'none'; form-action 'none'
```

| FR-024 requirement                                         | Met by                                                                                       |
| ---------------------------------------------------------- | -------------------------------------------------------------------------------------------- |
| Deny all sources by default                                | `default-src 'none'`                                                                         |
| Scripts only through a per-render random nonce             | `script-src 'nonce-…'`, with a fresh nonce from `createNonce()` on every render              |
| No `unsafe-eval` and no inline scripts                     | Neither keyword appears, and inline scripts carry no nonce                                   |
| Styles, images and fonts only from the extension's resources | `style-src`, `img-src` and `font-src` are `cspSource` only                                   |
| No network connections                                     | `connect-src` falls back to `default-src 'none'`                                             |
| Local resources limited to the built Webview assets        | `localResourceRoots: [dist/webview]` in `panel.ts`                                           |

The extension-unit tests in `tests/extension-unit/csp.test.ts` pin the policy. VS Code's `enableForms` defaults to on when scripts are enabled, but `form-action 'none'` blocks any submission.

## Analyzer environment allow-list (FR-023a)

`ANALYZER_ENVIRONMENT_ALLOW_LIST` in `src/extension/src/analyzer/environment.ts` passes only these variables:

- `PATH`
- `DOTNET_ROOT`, `DOTNET_ROOT(x86)` and `DOTNET_ROOT_X64`
- `TEMP`, `TMP` and `TMPDIR`
- `HOME`, `USERPROFILE` and `LOCALAPPDATA`
- `SystemRoot`, `windir` and `ComSpec`
- `LANG` and `LC_ALL`

It always sets `DOTNET_CLI_TELEMETRY_OPTOUT=1` and `DOTNET_NOLOGO=1`. This matches research R3 and the table in `docs/development.md` exactly. The analyzer reads no environment values: its only use of `Environment` is `Environment.Version`, to report the runtime version. An extension-unit test confirms that the planted canary variable is not passed through.

## Other observations

- PR #2, Dependabot's bump of `@types/node` from 24 to 26, is still open. The project targets Node 24 (`.nvmrc`), so the Node 26 typings would allow APIs that the supported runtime lacks. I recommend closing it, and adding a Dependabot `ignore` rule for `@types/node` major versions above the `.nvmrc` major.
