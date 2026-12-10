# Implementation Plan: Application Dependency Attribution (Feature 3)

**Branch**: `004-application-attribution` | **Date**: 2026-12-10 | **Spec**: [spec.md](spec.md)

**Input**: Feature specification from `/specs/004-application-attribution/spec.md`

## Summary

After the configuration and source scans, the analyzer reads the workspace's project files, classifies each as application, library, test, tooling or needing review, decides which applications each finding belongs to, and sends applications, dependencies and relationships that refer to findings by id. The panel replaces its flat lists with a view organised by application.

Technical approach ([research.md](research.md)): a new analyzer library `OutboundLens.Analyzer.Attribution`; project files read as XML and never evaluated; protocol 1.3 adding batch arrays to `scanWorkspace`; the Feature 0 graph schemas rewritten.

## Technical Context

**Language/Version**: C# on .NET 10 (analyzer); TypeScript 6 on Node 24 (extension host, Webview)

**Primary Dependencies**: Existing only. No new package.

**Storage**: None. Results are held in extension-host memory for the session.

**Testing**: xunit.v3 (analyzer unit and integration), Vitest (extension, Webview, scripts), VS Code test runner (integration and e2e)

**Target Platform**: VS Code 1.149+ on Windows x64 and Linux x64

**Project Type**: VS Code extension with an out-of-process analyzer

**Performance Goals**: 100 projects and 2,000 C# files in under 60 s (SC-007); cancellation within 2 s

**Constraints**: Offline; never builds, restores or evaluates repository code; project files of at most 5 MB; at most 10,000 findings and 100,000 attribution links per scan; protocol lines of at most 1 MiB

**Scale/Scope**: One new .NET library, three rewritten and two new contract schemas, 21 classification rules, one new results view

No unknowns remain.

## Constitution Check

*GATE: Passed before Phase 0 and re-checked after Phase 1 design.*

| Principle | Gate | Design response | Result |
|---|---|---|---|
| I — Product integrity | Two node types; edges only application → dependency; ambiguity surfaced | Records are applications, dependencies and attributions; libraries appear only as a name on evidence; review and unassigned records carry reasons | Pass |
| II — Evidence-based analysis | Traceable, explicit status, no runtime claims, partial results | Every record lists finding ids; statuses unchanged; fixed note in the view; unreadable projects become diagnostics | Pass |
| III — Local-first privacy | No transmission, no resolution, masked, untrusted input | No new values are read from the repository except project settings; XML without DTDs; no evaluation; dependency identity hashes masked text only | Pass |
| IV — Architectural discipline | Analysis out of process; versioned validated contracts | Attribution is its own analyzer library; the Webview only arranges what it is sent | Pass |
| V — Test-first | Failing test first; negative and ambiguous cases | Each rule gets an applying and a non-applying test before its code; invariants tested over the fixture | Pass |
| VI — Quality | Progress, cancellation, accessibility, measured performance | No new dependency; native disclosure controls; generated 100-project performance fixture | Pass |
| VII — Specification governance | Changes to earlier decisions recorded | Table below, ADR 0004 | Pass |

No constitutional exceptions are requested.

### Changes to earlier decisions

Recorded in `docs/adr/0004-application-attribution.md` and the architecture reference. Delivered specs are not rewritten.

| Earlier decision | Change | Reason |
|---|---|---|
| Feature 0 graph schemas | Rewritten; evidence is referred to by finding id | Never used; no desktop type; would copy every finding |
| Panel lists configuration findings and source references | Replaced by the application view | Clarified requirement (FR-018) |
| Unresolved references group across the workspace (F2 FR-017) | Separate per application | FR-017a |
| `GroupKey` lives in `Source` | Moves to `Configuration/Masking` | Configuration findings now need it |
| Test projects are recognised from their own project file (F1, F2) | Unconditional test packages in shared files, and the legacy test project type, also count | FR-003a; such projects would otherwise appear as applications |

## Project Structure

### Documentation (this feature)

```text
specs/004-application-attribution/
├── plan.md
├── research.md
├── data-model.md
├── quickstart.md
├── contracts/
│   ├── attribution-rules.md
│   ├── analyzer-attribution-protocol.md
│   └── webview-application-view.md
└── tasks.md              # created by /speckit-tasks
```

### Source Code (repository root)

```text
src/
├── contracts/schemas/
│   ├── application.schema.json              # rewritten
│   ├── external-dependency.schema.json      # rewritten
│   ├── attribution.schema.json              # rewritten
│   ├── review-project.schema.json           # new
│   ├── unassigned.schema.json               # new
│   ├── analyzer-notification.schema.json    # + new batch arrays
│   ├── scan-summary.schema.json             # + applicationCount
│   └── webview-message.schema.json          # + arrays on host/scanResults
├── analyzer/src/
│   ├── OutboundLens.Analyzer/               # wires the attributor
│   ├── OutboundLens.Analyzer.Core/          # protocol 1.3, IAttributor, sink
│   ├── OutboundLens.Analyzer.Configuration/ # shared project-file reading and group key
│   ├── OutboundLens.Analyzer.Source/        # uses the shared helpers
│   └── OutboundLens.Analyzer.Attribution/   # new
│       ├── Projects/        # ProjectFacts reader
│       ├── Classification/  # ordered rules
│       ├── Ownership/       # files → projects, library reachability
│       └── Attributor.cs    # findings → records
├── extension/src/
│   ├── analyzer/analyzer-client.ts          # new arrays, reference check
│   └── scan/scan-controller.ts              # holds attribution results
└── webview/src/results/
    ├── ApplicationsView.tsx                 # new
    ├── DependencyEntry.tsx                  # new
    ├── organise.ts                          # new: records → view
    ├── ResultsList.tsx                      # uses the new view
    └── SourceReferences.tsx, group-source.ts  # removed or folded in

tests/
├── analyzer-unit/Attribution/   # rules, ownership, attribution, identity
├── analyzer-integration/        # fixture, invariants, determinism, performance
├── extension-unit/, webview-unit/, extension-integration/
├── scripts-unit/                # scope guard covers the new project
└── fixtures/attribution/        # new, with expected-attribution.json

docs/
├── application-attribution.md          # new user documentation (FR-024)
└── adr/0004-application-attribution.md # new
```

**Structure Decision**: Keep the layout and add one analyzer library beside Configuration and Source.

## Delivery order

1. New project, scope guard, shared project-file helpers and group key (existing tests stay green). Then the wider test-project rule, test first, with configuration and source tests for it.
2. Contracts and protocol 1.3, with examples.
3. Project reading and classification (User Story 1).
4. Ownership and attribution of application files; end to end to a first application view (User Story 2). First demonstrable increment.
5. Libraries (User Story 3).
6. Review projects and unassigned reasons (User Story 4).
7. Limits, cancellation, determinism, performance.
8. Documentation, ADR, architecture update.

Until step 5, library findings are reported as unattributed, never guessed.

## Risks

| Risk | Mitigation |
|---|---|
| Real projects set `OutputType` conditionally or in imports, so many need review | Reason shown per project; literal `Directory.Build.props` values are read; limitation documented |
| A widely referenced library makes every application look alike | "Through *library*" on each such dependency; 100,000-link limit |
| Replacing the lists loses a detail users had | View contract lists every field; the existing Webview tests are ported, not deleted |
| The wider test rule skips files that were reported before | Only unconditional packages count; a test proves a conditional one changes nothing; limitation documents updated |
| Wildcard matching is slow on large repositories | Matched against the walk's file list; covered by the performance fixture |
| Extension and end-to-end tests depend on the old view | Updated in step 4 together with the view |
| Activation test (SC-011) is sensitive on Windows runners | Bundle size grows with new validators; watch the logged time |

## Complexity Tracking

No constitution violations.
