# Validation: Dependency classification, identity and grouping

Run on 2026-12-11, Windows 11 x64, VS Code 1.150.0 for the editor tests, branch `005-dependency-classification` (uncommitted working tree).

## Automated steps of [quickstart.md](../quickstart.md)

| Command                  | Result                                                                |
| ------------------------ | --------------------------------------------------------------------- |
| `npm run check`          | Passed: format, lint, type check, contracts up to date                |
| `npm test`               | Passed (below)                                                        |
| `npm run package`        | Passed: `outboundlens-0.1.0.vsix`, 23 files, 4.05 MB                  |
| `npm run package:verify` | Passed: required content present, nothing forbidden                   |

| Test suite                   | Passed |
| ---------------------------- | ------ |
| Scripts                      | 267    |
| Extension unit               | 352    |
| Webview unit                 | 156    |
| Analyzer unit                | 1404   |
| Analyzer integration         | 56     |
| VS Code extension tests      | 6      |
| VS Code end-to-end tests     | 6      |

No test was skipped. Linux was not run locally.

## Where the quickstart's claims are tested

| Claim                                                       | Test                                                      |
| ----------------------------------------------------------- | --------------------------------------------------------- |
| Exactly the expected dependencies, categories and products  | `ClassificationScanTests`, `expected-dependencies.json`   |
| No secret in grouped or matched results, stdout or stderr   | `SecretLeakTests`                                         |
| Identifiers survive moved lines, new references and a move  | `IdentifierStabilityTests`                                |
| Ten scans give the same results in the same order           | `ClassificationScanTests`                                 |
| 100 projects and 2,000 files, with grouping, in under 60 s  | `AttributionPerformanceTests` (SC-007)                    |
| A scan stopped before grouping sends no dependency          | `ResilienceTests`, `LimitTests`                           |

## Checks by hand

**Not run.** They need a person looking at the panel. Press F5 with **Run OutboundLens (no other extensions, classification fixture)**, run **OutboundLens: Scan Workspace**, and check:

- [ ] 1. Each dependency appears once under its application, with a coloured category and its name.
- [ ] 2. A dependency declared in settings and used in code lists both; selecting the code location opens that line.
- [ ] 3. A code location matched through a setting says "Matched by setting name".
- [ ] 4. No password, key or query string is visible anywhere.
- [ ] 5. Scanning again gives the same list in the same order.
- [ ] 6. Categories are readable in light, dark and high-contrast themes.

## Notes

- One analyzer integration run failed a repeated-scan test (`Ten_scans_give_the_same_findings_groups_and_order`) and took 29 minutes. Windows had entered Modern Standby for 28 of them. The likely cause is a wall-clock timeout firing in a suspended scan, but this was not proven. 25 repeated scans afterwards were identical, and every later run passed.
- The cache connection string case in the fixture is under `Redis:ConnectionString`, because Feature 1 reads such a value only under a key that names an endpoint.
