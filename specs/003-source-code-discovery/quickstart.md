# Quickstart: Validate Source-Code Discovery

Prerequisites and setup are unchanged ([docs/development.md](../../docs/development.md)).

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

1. Press F5 to launch the Extension Development Host and open `tests/fixtures/source-discovery`. Do not restore packages in the fixture.
2. Run **OutboundLens: Scan Workspace**.

| Check | Expected | Covers |
|---|---|---|
| Source references | Match `expected-source-findings.json` in the fixture | SC-001, SC-002 |
| Anything from test, `Generated`, `bin` or comment seeds | Absent | FR-005, FR-010 |
| `ConnectionTest.cs` (declares no tests) | Its reference is listed | FR-005 |
| Select an occurrence with Enter | Editor opens at that line and column | SC-003, SC-008 |
| "Declared at" on a constant | Opens the constant | FR-011 |
| Repeated address | One group, correct count, every location | SC-004 |
| Hard-coded connection string | Server visible, password `***` | SC-005 |
| Search the OutboundLens output log for `OUTBOUNDLENS_CANARY` | No matches | SC-005 |
| `configuration["Repeats:Url"]` client setup | Unresolved, key name shown | FR-012 |
| `client.GetAsync(url)` | Not listed | FR-008 |
| File with a syntax error | Listed under **Problems**; scan partial; its other references present | FR-023 |
| Delete a listed file, then open its occurrence | "No longer available" message | User Story 2 |
| Keyboard only; light, dark and high-contrast themes | Works | Principle VI |

## 3. Performance and cancellation

Analyzer integration tests generate 2,000 C# files and assert completion under 60 s (SC-006), and that a killed scan ends within 2 s (SC-007).

Details: [protocol](contracts/analyzer-workspace-scan-protocol.md), [rules](contracts/source-discovery-rules.md), [data model](data-model.md).
