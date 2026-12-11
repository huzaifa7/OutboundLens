# Quickstart: validating classification and grouping

## Prerequisites

As in the repository README (Node 24, .NET 10 SDK). From the repository root:

```powershell
npm ci
npm run build
```

## Automated

```powershell
npm run check
npm test
npm run package
npm run package:verify
```

`npm run build` must come before the analyzer integration tests, which run the published analyzer.

## Fixture

`tests/fixtures/classification/` with `expected-dependencies.json`:

| Part | Proves |
|---|---|
| At least one dependency per category, from configuration and from code | Categories and products (User Story 2) |
| `PaymentsUrl` and `TermsOfServiceLink` that no code calls | HTTP/API and Other/Unclassified |
| One destination in configuration and code, differing in case, default port, trailing slash and credentials | One dependency (User Story 1) |
| A database as a connection string and as a service address | One dependency |
| Two paths, two databases and two queues on shared hosts; `http` and `https` | Separate dependencies |
| Code reading `Payments:Url` and a connection string by name; two environment files with different values; the same key in another application; a read through a section variable and through chained sections; a section passed as a parameter | Whole setting names, matching, and when it does not happen |
| Two unnamed client uses in one method, and one in another method | Grouped by place |
| One destination used as a cache and as a database | Two dependencies |
| Canary secrets in values that group together | Nothing leaks (User Story 3) |

Identifier stability (User Story 4) is an integration test: it scans a copy of the fixture, inserts lines, adds a second reference, a second unnamed use in the same method and an unrelated dependency, scans again and compares identifiers.

## By hand

Press F5 with **Run OutboundLens (no other extensions, classification fixture)**, run **OutboundLens: Scan Workspace**, and check:

1. Each dependency appears once under its application, with a coloured category and its name.
2. A dependency declared in settings and used in code lists both; selecting the code location opens that line.
3. A code location matched through a setting says "Matched by setting name".
4. No password, key or query string is visible anywhere.
5. Scanning again gives the same list in the same order.
6. Categories are readable in light, dark and high-contrast themes.

Expected results are in `expected-dependencies.json`; the rules are in [contracts/classification-rules.md](contracts/classification-rules.md).
