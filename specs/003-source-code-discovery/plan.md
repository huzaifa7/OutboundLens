# Implementation Plan: Production Source-Code Discovery (Feature 2)

**Branch**: `003-source-code-discovery` | **Date**: 2026-12-10 | **Spec**: [spec.md](spec.md)

**Input**: Feature specification from `/specs/003-source-code-discovery/spec.md`

## Summary

Extend the workspace scan so that, after configuration, the analyzer reads production C# source with Roslyn, matches an explicit catalogue of dependency patterns, masks every destination with the Feature 1 rules, and streams one record per occurrence. The panel groups occurrences and lets the developer open each one in the editor.

Technical approach ([research.md](research.md)): a new analyzer library `OutboundLens.Analyzer.Source`; a source-only compilation per project with no package references, so results do not depend on what is restored; protocol 1.2 with a `scanWorkspace` method; one new Webview message, `webview/openSource`.

## Technical Context

**Language/Version**: C# on .NET 10 (analyzer); TypeScript 6 on Node 24 (extension host, Webview)

**Primary Dependencies**: Existing, plus one new package: `Microsoft.CodeAnalysis.CSharp` 5.12.0 (research R1)

**Storage**: None. Results are held in extension-host memory for the session.

**Testing**: xunit.v3 (analyzer unit and integration), Vitest (extension, Webview, scripts), VS Code test runner (integration and e2e)

**Target Platform**: VS Code 1.149+ on Windows x64 and Linux x64

**Project Type**: VS Code extension with an out-of-process analyzer

**Performance Goals**: 2,000 C# files in under 60 s (SC-006); cancellation within 2 s (SC-007)

**Constraints**: Offline; never builds, restores or loads repository code; no environment reads; source files of at most 5 MB and syntax depth of at most 400; at most 10,000 findings per scan; protocol lines of at most 1 MiB

**Scale/Scope**: One new .NET library, one analyzer method, one new contract schema, one new Webview message, one new results section, about 25 catalogue patterns

No unknowns remain.

## Constitution Check

*GATE: Passed before Phase 0 and re-checked after Phase 1 design.*

| Principle | Gate | Design response | Result |
|---|---|---|---|
| I — Product integrity | No code graph; test, generated, build, vendor content excluded | Class and method are text on an occurrence only; exclusions in [rules](contracts/source-discovery-rules.md) §2, each tested | Pass |
| II — Evidence-based analysis | Traceable, explicit status, no runtime claims, partial results | Every record has a location and status; fixed note in the view; per-file diagnostics | Pass |
| III — Local-first privacy | No transmission, no resolution, masked before display, untrusted input | Feature 1 maskers reused; only the destination argument is read; no MSBuild, generators or assembly loading; depth limit | Pass |
| IV — Architectural discipline | Analysis out of process; versioned validated contracts | Roslyn confined to one library; Webview sends ids, never paths | Pass |
| V — Test-first | Failing test first; negative and security paths | Each catalogue entry gets a detecting and a non-detecting test before its code; canary fixtures | Pass |
| VI — Quality | Vetted dependency, progress, cancellation, accessibility, measured performance | Dependency register entry; native keyboard controls; generated performance fixture | Pass |
| VII — Specification governance | Changes to earlier decisions recorded | Table below, ADR 0003 | Pass |

No constitutional exceptions are requested.

### Changes to earlier decisions

Recorded in `docs/adr/0003-source-discovery.md` and the architecture reference. Delivered specs are not rewritten.

| Earlier decision | Change | Reason |
|---|---|---|
| No Roslyn (F0 FR-032) | Allowed in `OutboundLens.Analyzer.Source` only | This is the feature |
| Analyzer methods are `health` and `scanConfiguration` | Adds `scanWorkspace`; the extension now uses it | One scan covers both |
| Network and environment bans match any mention | Match code only, not string literals or comments | The catalogue must name those APIs |
| Webview cannot cause files to open | It may ask to open a reported finding by id | Navigation is required |
| Source navigation belongs to Feature 6 (F1 FR-024) | Opening source occurrences moves to Feature 2 | Required by this feature's acceptance criteria |

## Project Structure

### Documentation (this feature)

```text
specs/003-source-code-discovery/
├── plan.md
├── research.md
├── data-model.md
├── quickstart.md
├── contracts/
│   ├── analyzer-workspace-scan-protocol.md
│   ├── webview-source-messages.md
│   └── source-discovery-rules.md
└── tasks.md              # created by /speckit-tasks
```

### Source Code (repository root)

```text
src/
├── contracts/schemas/
│   ├── source-finding.schema.json             # new
│   ├── analyzer-request.schema.json           # + scanWorkspace
│   ├── analyzer-notification.schema.json      # + batch.sourceFindings
│   ├── scan-summary.schema.json               # + sourceFilesFound
│   └── webview-message.schema.json            # + openSource, sourceFindings
├── analyzer/src/
│   ├── OutboundLens.Analyzer/                 # wires both scanners
│   ├── OutboundLens.Analyzer.Core/            # protocol, shared limit and sink
│   ├── OutboundLens.Analyzer.Configuration/   # walker made reusable; masking shared with Source
│   └── OutboundLens.Analyzer.Source/          # new
│       ├── Projects/       # project files, imports, file ownership
│       ├── Selection/      # source exclusions
│       ├── Catalogue/      # pattern table
│       ├── Analysis/       # compilation, matching, value resolution, containing member
│       ├── Findings/       # factory (masking), grouping key
│       └── SourceScanner.cs
├── extension/src/
│   ├── analyzer/analyzer-client.ts            # scanWorkspace, source findings
│   ├── scan/scan-controller.ts                # holds source findings and folder paths
│   ├── scan/open-source.ts                    # new
│   └── panel/                                 # route openSource
└── webview/src/results/
    ├── ResultsList.tsx
    ├── SourceReferences.tsx                   # new
    └── group-source.ts                        # new

tests/
├── analyzer-unit/Source/        # catalogue, resolution, exclusions, masking, grouping
├── analyzer-integration/        # fixture, canaries, resilience, performance
├── extension-unit/, webview-unit/, extension-integration/
├── scripts-unit/                # scope guard, fixture policy
└── fixtures/source-discovery/   # new, with expected-source-findings.json

docs/
├── source-discovery.md          # new user documentation (FR-025)
├── dependencies.md              # + Roslyn
└── adr/0003-source-discovery.md # new
```

**Structure Decision**: Keep the layout and add one analyzer library beside Configuration, as the Feature 1 plan anticipated.

## Delivery order

1. Dependency register, new project, scope-guard update.
2. Contracts and protocol 1.2, with examples.
3. File selection and exclusions (User Story 3).
4. Matching, value resolution and masking for HTTP and database patterns, end to end in the analyzer (User Stories 1 and 5).
5. Extension and Webview: results and opening a location (User Story 2). First demonstrable increment.
6. Messaging, caching, storage and named-literal patterns.
7. Grouping (User Story 4).
8. Syntax errors, limits, cancellation, performance (User Story 6).
9. Documentation, ADR, architecture update.

Masking ships with the first pattern; no step may return a value that has not been through it.

## Risks

| Risk | Mitigation |
|---|---|
| Name-based type matching gives false positives | Repository types checked first; unimported matches are only "inferred"; non-detecting test per pattern |
| Deeply nested source crashes the analyzer | Depth check before semantic analysis, with a hostile-input test |
| Many unresolved database or client setups make the list noisy | Unresolved is reported only for established types; grouped by key name |
| VSIX size grows | Checked by `package:verify`; only the C# compiler assemblies are added |

## Complexity Tracking

No constitution violations.
