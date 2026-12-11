# Implementation Plan: Dependency Classification, Identity and Grouping (Feature 4)

**Branch**: `005-dependency-classification` | **Date**: 2026-12-11 | **Spec**: [spec.md](spec.md)

**Input**: Feature specification from `/specs/005-dependency-classification/spec.md`

## Summary

The analyzer gives every finding a category and a normalised destination, matches code that reads a setting to that setting's declaration, and groups configuration and source evidence into one dependency per destination, with a stable identifier and, where known, a product. The panel shows each dependency once with all its evidence and a coloured category.

Technical approach ([research.md](research.md)): new code in the existing attribution library, replacing `DependencyIdentity`; `DestinationKey` rewritten so every written form normalises the same way; everything computed from already-masked text; protocol 1.4.

## Technical Context

**Language/Version**: C# on .NET 10 (analyzer); TypeScript 6 on Node 24 (extension host, Webview)

**Primary Dependencies**: Existing only. No new package.

**Storage**: None. Results are held in extension-host memory for the session.

**Testing**: xunit.v3 (analyzer unit and integration), Vitest (extension, Webview, scripts), VS Code test runner (integration and e2e)

**Target Platform**: VS Code 1.149+ on Windows x64 and Linux x64

**Project Type**: VS Code extension with an out-of-process analyzer

**Performance Goals**: 100 projects and 2,000 C# files in under 60 s (SC-007); cancellation within 2 s

**Constraints**: Offline; never builds or evaluates repository code; at most 10,000 findings and 100,000 attribution links per scan; protocol lines of at most 1 MiB

**Scale/Scope**: No new project; three changed contract schemas; one changed view component

No unknowns remain.

## Constitution Check

*GATE: Passed before Phase 0 and re-checked after Phase 1 design.*

| Principle | Gate | Design response | Result |
|---|---|---|---|
| I — Product integrity | Two node types; edges only application → dependency; ambiguity surfaced | Same record types; conflicting categories stay separate; unclassified is explicit | Pass |
| II — Evidence-based analysis | Traceable, explicit status, no runtime claims | No finding dropped; a setting-name match is labelled, keeps its unresolved status and carries a fixed note | Pass |
| III — Local-first privacy | Masked, never logged, no resolution | Category, product and identifiers are computed from masked text only; matching compares key names, never reads a value | Pass |
| IV — Architectural discipline | Analysis out of process; versioned validated contracts | All decisions in the analyzer; the Webview maps ids to fixed text | Pass |
| V — Test-first | Failing test first; negative and ambiguous cases | Every rule gets an applying and a non-applying test; invariants tested over fixtures | Pass |
| VI — Quality | Accessibility, measured performance, no new dependency | Theme colours with text names; grouping is linear in findings | Pass |
| VII — Specification governance | Changes to earlier decisions recorded | Table below, ADR 0005 | Pass |

No constitutional exceptions are requested.

### Changes to earlier decisions

Recorded in `docs/adr/0005-dependency-classification.md` and the architecture reference. Delivered specs are not rewritten.

| Earlier decision | Change | Reason |
|---|---|---|
| Configuration and source dependencies are separate (F2 FR-019, F3 FR-017) | Grouped by one identity | FR-010 |
| Confirmed and inferred are separate groups (F2 FR-017) | One dependency | FR-012 |
| Code is never matched to configuration (F2 FR-012) | Matched by setting name within an application | FR-013a |
| Source findings carry `groupKey` | Removed | Research R8 |
| A setting read through a section is named by its last part (F2) | Whole key path, or no name | FR-013a; the partial name is wrong |
| A finding with an unnamed reference stands alone (F3 FR-017a) | Grouped with others in the same place | FR-013b; identifiers must not depend on lines |
| `ExternalDependency` has `origin` and `unresolved` | Replaced by `status`; `product` added | A dependency can have both origins |

## Project Structure

### Documentation (this feature)

```text
specs/005-dependency-classification/
├── plan.md
├── research.md
├── data-model.md
├── quickstart.md
├── contracts/
│   ├── classification-rules.md
│   ├── analyzer-dependency-protocol.md
│   └── webview-dependency-view.md
└── tasks.md              # created by /speckit-tasks
```

### Source Code (repository root)

```text
src/
├── contracts/schemas/
│   ├── external-dependency.schema.json      # category, product, status
│   ├── attribution.schema.json              # + matchedBySettingName
│   └── source-finding.schema.json           # - groupKey
├── analyzer/src/
│   ├── OutboundLens.Analyzer.Core/Protocol/             # records, version 1.4
│   ├── OutboundLens.Analyzer.Configuration/Masking/
│   │   └── DestinationKey.cs                # rewritten: one normalised destination
│   ├── OutboundLens.Analyzer.Source/
│   │   ├── Analysis/ValueResolver.cs        # whole setting names
│   │   └── Findings/GroupKey.cs             # removed
│   └── OutboundLens.Analyzer.Attribution/
│       ├── Dependencies/                    # new
│       │   ├── Classification.cs            # category of a finding
│       │   ├── Products.cs                  # cloud hosts and products
│       │   ├── SettingMatcher.cs            # code → setting
│       │   └── DependencyGrouper.cs         # identity, status, identifiers
│       ├── DependencyIdentity.cs            # removed
│       └── Relationships.cs                 # who has it, then which dependency
├── extension/src/                           # new record shapes only
└── webview/src/
    ├── results/DependencyEntry.tsx          # category, product, origin, matched rows
    ├── results/organise.ts                  # label from unmatched evidence
    └── styles.css                           # category swatches

tests/
├── analyzer-unit/Attribution/               # classification, products, matching, identity
├── analyzer-unit/{Configuration,Source}/    # destination forms, setting names
├── analyzer-integration/                    # fixture, invariants, stability, secrets, performance
├── extension-unit/, webview-unit/, extension-integration/
└── fixtures/classification/                 # new, with expected-dependencies.json

docs/
├── dependency-classification.md             # new user documentation (FR-021)
└── adr/0005-dependency-classification.md    # new
```

**Structure Decision**: No new project. Classification and grouping sit in the attribution library because matching by setting name needs to know which application has each finding.

## How a scan groups

1. Decide which applications have each finding (as now).
2. For each finding, work out its destination or references, its own category and any product.
3. Match unresolved setting reads to declarations in the same application.
4. Settle one category per destination, then build identities, identifiers and status.
5. Send dependencies, then attributions and unassigned records (as now).

## Delivery order

1. Contracts and protocol 1.4 with examples; records, host and Webview compile against them, behaviour unchanged.
2. Normalised destination (rewrite `DestinationKey`), test first.
3. Whole setting names in `ValueResolver`, test first.
4. Grouping across configuration and source, with stable identifiers.
5. Matching by setting name, then the view. Completes User Story 1, the first demonstrable increment.
6. Categories and products (User Story 2), including the view's swatches.
7. Secret canaries over grouped results (User Story 3) and identifier stability (User Story 4). Their rules hold from step 4; these tests prove them end to end.
8. Limit, determinism, performance.
9. Documentation, ADR, architecture update.

Masking is unchanged throughout, so no step can expose more than is shown today.

## Risks

| Risk | Mitigation |
|---|---|
| Two different things are grouped | Identity keeps path, resource and non-default port; each rule has a counter-test; every location stays listed |
| A setting-name match joins the wrong setting | Only whole key paths, only within one application, labelled in the view (research R5) |
| A section passed as `IConfiguration` is taken for the root | Documented limitation; the match is labelled and every location can be opened |
| Values that cannot be told apart in one place share a dependency | Intended (FR-013b); every location is listed |
| Different database products on one server with default ports merge | Documented; no product is shown when they disagree |
| Existing fixtures' expected results change | Update `expected-attribution.json` in step 5, reviewing each changed line against the rules |
| The cloud host list goes stale | It is one table in the rules and one file in code; unknown hosts fall back safely |

## Complexity Tracking

No constitution violations.
