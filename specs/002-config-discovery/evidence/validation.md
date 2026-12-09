# Validation: Configuration discovery

**Date**: 2026-12-09 · **Platform**: Windows 11, VS Code 1.150.0 · **Commit validated**: `b8b5904`

## Automated checks

`npm run check` (format, lint, type check, contract freshness): passed.

`npm test`: passed, with no retries or skipped tests.

| Harness | Passed |
| --- | --- |
| scripts-unit | 263 |
| extension-unit | 285 |
| webview-unit | 40 |
| analyzer-unit | 552 |
| analyzer-integration | 22 |
| extension-integration | 5 |
| extension-e2e | 6 |

`npm run package` and `npm run package:verify`: passed. The VSIX has 17 entries, includes `OutboundLens.Analyzer.Configuration.dll` and contains no fixtures.

## Manual walk-through

The maintainer ran the walk-through in [quickstart.md](../quickstart.md) on 2026-12-09 and reported that all checks passed: the results list, masking, unresolved references, the Local, inferred and Git-ignored markers, the Problems entry, excluded folders, a log free of secrets and paths, keyboard-only scanning, and light and dark themes. Cancelling by hand was optional (the fixture scans too quickly) and is covered by the automated tests.

## Continuous integration

All checks on [PR #15](https://github.com/huzaifa7/OutboundLens/pull/15) passed at `878990e`, including `build-test` on Ubuntu and Windows, `lint`, CodeQL and dependency review.

## Success criteria

| Criterion | Evidence |
| --- | --- |
| SC-001, SC-002: every seeded value found, nothing else | `ConfigurationScanTests` compares the whole fixture with `expected-findings.json` |
| SC-003: no planted secret in any output | `SecretLeakTests` (stdout, stderr, environment variables); editor log and result checks |
| SC-004: every reference form unresolved, no invented values | `ReferenceTests`, `SecretLeakTests` |
| SC-005: bad files reported, other results kept | `ResilienceTests` |
| SC-006: 10,000 files under 30 s | `PerformanceTests` |
| SC-007: cancel ends the analyzer within 2 s | `PerformanceTests`; host cancel tests in `analyzer-scan.test.ts` |
| SC-008: one action to results | `scan.test.ts` and `walking-skeleton.test.ts` |

