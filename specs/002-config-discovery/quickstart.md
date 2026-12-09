# Quickstart: Validate Configuration Discovery

Prerequisites and setup are unchanged from F0 ([docs/development.md](../../docs/development.md)).

```bash
npm run setup
npm run build
```

## 1. Automated checks

```bash
npm run check
npm test
```

Expected: all seven harnesses pass.

## 2. Manual walk-through

1. So that one file is Git-ignored, copy `tests/fixtures/config-discovery/appsettings.json` to `appsettings.Local.json` beside it, and add that path to `.git/info/exclude`. Do this before scanning, and remove both afterwards.
2. Press F5 to launch the Extension Development Host and open `tests/fixtures/config-discovery`.
3. Run **OutboundLens: Scan Workspace**.

| Check | Expected | Covers |
|---|---|---|
| Results list | Matches `expected-findings.json` in the fixture, plus the copy made in step 1 | SC-001, SC-002 |
| Connection string and webhook entries | Server and host visible; passwords and webhook path show `***` | SC-003 |
| Search the OutboundLens output log for `OUTBOUNDLENS_CANARY` | No matches | SC-003 |
| `${…}` and `%…%` entries | Under **Unresolved**, with names only | SC-004 |
| `localhost` entry | Tagged "Local" | FR-009a |
| `TermsOfServiceLink` entry | Status "inferred" | FR-008a |
| `appsettings.Local.json` entry | Tagged "Git-ignored" | FR-005a |
| Broken settings file | Listed under **Problems**; scan marked partial; other results present | SC-005 |
| Files under the test project and `bin` | Absent | FR-005 |
| Keyboard only: scan, move through results | Works; focus is never lost | Principle VI |

## 3. Cancellation and performance

An analyzer integration test generates 10,000 files (200 configuration files) in a temporary directory and asserts completion under 30 s (SC-006). A second test cancels mid-scan and asserts the process has gone within 2 s (SC-007).

Protocol details: [analyzer-scan-protocol.md](contracts/analyzer-scan-protocol.md).
