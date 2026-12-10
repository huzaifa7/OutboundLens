# Quickstart: validating application attribution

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

`tests/fixtures/attribution/` with `expected-attribution.json`:

| Part | Proves |
|---|---|
| One project per application type | Classification (User Story 1) |
| Class libraries, test project, packaged-tool project | They are not applications |
| Two applications with their own configuration and code, one destination in common | One dependency, two relationships (User Story 2) |
| A library used by two of three applications; a library reached through another; a library nothing references; a library only a test project and another library reference | Library rules (User Story 3) |
| A library with `appsettings.json`, and one application that includes it | Library configuration rule |
| The same unresolved setting name in two applications | Two dependencies |
| Conditional output type, unreadable project, two projects in one folder, a file outside any project, a reference cycle | Review and unattributed cases (User Story 4) |
| Source shared by wildcard; a folder with an F# project under a C# one | File ownership |

The fixture contains no package references, because the repository's fixture policy forbids them. Benchmark projects, test packages from shared settings files (including that a conditional one changes nothing) and the link limit are covered by unit tests that create their own files.

## By hand

Press F5 with **Run OutboundLens (no other extensions, source fixture)** retargeted to the attribution fixture, run **OutboundLens: Scan Workspace**, and check:

1. Applications are listed with their types; libraries, tests and tools are not.
2. Opening an application shows its dependencies, and a library dependency says "Through …".
3. Selecting a source location opens that line.
4. Shared, unattributed and needs-review entries each give a reason.
5. Everything is reachable with the keyboard, in light, dark and high-contrast themes.

Expected results are in `expected-attribution.json`; the rules are in [contracts/attribution-rules.md](contracts/attribution-rules.md).
