# Validation: Source-code discovery

**Date**: 2026-12-10 · **Platform**: Windows 11, VS Code 1.150.0 · **Commit validated**: the commit on `003-source-code-discovery` that adds this record

## Automated checks

`npm run check` (format, lint, type check, contract freshness): passed.

`npm test`: passed on Windows, with no retries.

| Harness               | Passed |
| --------------------- | ------ |
| scripts-unit          | 266    |
| extension-unit        | 326    |
| webview-unit          | 69     |
| analyzer-unit         | 954    |
| analyzer-integration  | 29     |
| extension-integration | 6      |
| extension-e2e         | 6      |

One analyzer unit test (a locked, unreadable file) runs only on Windows and is skipped elsewhere.

`npm run package` and `npm run package:verify`: passed. The VSIX has 21 entries and is 3.94 MB. About 3.73 MB of that, compressed, is new: `Microsoft.CodeAnalysis.CSharp.dll` (2.52 MB), `Microsoft.CodeAnalysis.dll` (1.15 MB) and `OutboundLens.Analyzer.Source` (0.07 MB).

## Manual walk-through

The maintainer ran the walk-through in [quickstart.md](../quickstart.md) section 2 on 2026-12-10 and reported that all checks passed.

The first attempt used the **Run OutboundLens** launch configuration, and the Extension Development Host closed as it started: its extension host exited with code 134. The walk-through was then run with **Run OutboundLens (no other extensions, source fixture)**, which disables other installed extensions, and the window stayed open. Which extension, if any, caused the exit was not identified.

## Continuous integration

Not yet run: nothing has been pushed.

## Success criteria

| Criterion                                                    | Evidence                                                                             |
| ------------------------------------------------------------ | ------------------------------------------------------------------------------------ |
| SC-001, SC-002: expected references found, nothing excluded  | `SourceScanTests` compares the whole fixture with `expected-source-findings.json`; `ExclusionTests` |
| SC-003: an occurrence opens at its line and column           | `scan.test.ts` (editor), `open-source.test.ts`                                       |
| SC-004: repeats grouped, every location kept, deterministic  | `GroupKeyTests`, `SourceScanTests` (10 runs), `group-source.test.ts`                 |
| SC-005: no planted secret in any output                      | `SourceMaskingTests`, `SecretLeakTests` (stdout, stderr, environment variables)      |
| SC-006: 2,000 C# files under 60 s                            | `SourcePerformanceTests`                                                             |
| SC-007: cancel ends the analyzer within 2 s                  | `SourcePerformanceTests`                                                             |
| SC-008: one action from a dependency to its declaring code   | `scan.test.ts` opens both the use and the declaration                                |

## Found during implementation

Parts of the Roslyn parser and lexer recurse without a limit: deeply nested tuple types, generic types, patterns, interpolated strings or `#if` blocks overflow the stack and end the analyzer, and deeply nested collection expressions take minutes. The depth check planned in research R10 runs after parsing, which is too late for these, so a check of the text and tokens now runs first (`NestingGuard`, tested in `ResilienceTests`). It is a heuristic: input constructed to hide nesting from it could still make a scan fail. This is listed in [the limitations](../../../docs/source-discovery.md#known-limitations).
