---
description: "Task list for Feature 4: Dependency classification, identity and grouping"
---

# Tasks: Dependency Classification, Identity and Grouping (Feature 4)

**Input**: Design documents from `specs/005-dependency-classification/`: [plan.md](plan.md), [spec.md](spec.md), [research.md](research.md), [data-model.md](data-model.md), [contracts/](contracts/), [quickstart.md](quickstart.md)

**Tests**: Required (constitution Principle V, spec FR-022). In every phase, write the tests first and see them fail before implementing. Every rule gets a test where it applies and one where it does not.

## Format: `[ID] [P?] [Story] Description`

- **[P]**: can run in parallel (different files, no dependency on an unfinished task)
- **[Story]**: US1–US4, matching the user stories in spec.md

## Path shorthand

| Short | Path |
|---|---|
| `ATT/` | `src/analyzer/src/OutboundLens.Analyzer.Attribution/` |
| `CORE/` | `src/analyzer/src/OutboundLens.Analyzer.Core/` |
| `CONF/` | `src/analyzer/src/OutboundLens.Analyzer.Configuration/` |
| `SRC/` | `src/analyzer/src/OutboundLens.Analyzer.Source/` |
| `UT/` | `tests/analyzer-unit/OutboundLens.Analyzer.UnitTests/` |
| `IT/` | `tests/analyzer-integration/OutboundLens.Analyzer.IntegrationTests/` |
| `WEB/` | `src/webview/src/results/` |
| `FIX/` | `tests/fixtures/classification/` |

"Rules §n" means [contracts/classification-rules.md](contracts/classification-rules.md).

---

## Phase 1: Setup

- [X] T001 Create and switch to the git branch `005-dependency-classification` from `main`, keeping the uncommitted `specs/005-dependency-classification/`; run `npm ci`, `npm run build` and `npm test` and confirm they pass before any change

---

## Phase 2: Foundational (blocks every story)

**Purpose**: Protocol 1.4 record shapes, with behaviour otherwise unchanged. [contracts/analyzer-dependency-protocol.md](contracts/analyzer-dependency-protocol.md)

- [X] T002 [P] Add the valid and invalid examples listed under Conformance in `contracts/analyzer-dependency-protocol.md` to `src/contracts/examples/valid/` and `src/contracts/examples/invalid/`, and update the existing dependency, notification and webview-message examples to the new shapes
- [X] T003 [P] Change `src/contracts/schemas/external-dependency.schema.json`, implementing data-model.md `ExternalDependency.id`, `ExternalDependency.category`, `ExternalDependency.product` and `ExternalDependency.status`; remove `origin` and `unresolved`
- [X] T004 [P] Add data-model.md `Attribution.matchedBySettingName` to `src/contracts/schemas/attribution.schema.json`
- [X] T005 Set protocol 1.4 in `src/contracts/src/index.ts` and `CORE/Protocol/ProtocolVersions.cs`; update `CORE/Protocol/ExternalDependency.cs` and `CORE/Protocol/AttributionRecord.cs` to match T003 and T004; run `npm run contracts:generate`; update the version `1.3` in `UT/RequestDispatcherTests.cs`, `UT/ScanProtocolTests.cs`, `IT/ScanRunner.cs`, `tests/extension-integration/scan.test.ts`, `tests/extension-unit/{analyzer-client,analyzer-scan,host-session,message-router}.test.ts`, `tests/webview-unit/{App,dependency-entry,results-list}.test.tsx` and `tests/webview-unit/view-fixtures.ts`
- [X] T006 Make everything compile and pass with the new shapes: in `ATT/DependencyIdentity.cs` set `Status` from the finding and keep `Category` as now; update `UT/ScanProtocolTests.cs`, `UT/Attribution/DependencyIdentityTests.cs`, `IT/AttributionScanTests.cs`, `tests/extension-unit/fakes/attribution-records.ts`, `tests/webview-unit/attribution-records.ts`, `tests/webview-unit/view-fixtures.ts`, and any use of `origin` or `unresolved` in `src/webview/src/` (the view takes origin from each finding)

**Checkpoint**: `npm run check` and `npm test` pass; a scan groups as it did before.

---

## Phase 3: User Story 1 — One entry per external system, with all its evidence (P1) 🎯 MVP

**Goal**: Configuration and code that name the same destination, or code that reads a declared setting, appear as one dependency with every location; different resources stay apart.

**Independent test**: Scan a fixture naming the same destinations in configuration and code in different forms, beside different resources on shared hosts. Each logical dependency appears once with every location.

### Normalised destination

- [X] T007 [P] [US1] Write failing tests in `UT/Configuration/DestinationKeyTests.cs` for every row and bullet of Rules §3, with counter-cases: case of scheme and host; default ports with and without a scheme; each dropped scheme and the kept `rediss`, `amqps`, `mongodb+srv`; connection string equal to service URI; `tcp:` prefix, `server,port` and instance names; path and resource case; host order; trailing dot; cache connection string; a secure scheme inside a server field is kept; network share; masked and variable parts compared as written; no destination for `***` or a connection string with no server. Port the still-valid cases from `UT/Source/GroupKeyTests.cs`
- [X] T008 [US1] Rewrite `CONF/Masking/DestinationKey.cs` to return a `Destination` record (protocol, host, port, resource) or null, from masked text only (data-model.md Destination; Rules §3), passing T007

### Whole setting names

- [X] T009 [P] [US1] Write failing tests in `UT/Source/ValueResolverTests.cs` for every row of Rules §9, including chained `GetSection`/`GetRequiredSection`, a local and a `readonly` field assigned once, a reassigned local, an `IConfigurationSection` parameter, a field assigned a section in a constructor, an `IConfiguration` parameter (root), a non-constant name, and a whole path that the Feature 1 display rules withhold
- [X] T010 [US1] Change `Origin` and `SectionPath` in `SRC/Analysis/ValueResolver.cs` so that a configuration reference's name is the whole key path or null (data-model.md `SourceFinding.reference.name`; research R5), reusing the assigned-once check already there, passing T009; update any expectation in `UT/Source/` that relied on a partial name

### Grouping

- [X] T011 [P] [US1] Write failing tests in `UT/Attribution/DependencyGrouperTests.cs` for Rules §4, §6 and §7 and spec FR-004: configuration and source merge; confirmed and inferred merge with status `confirmed`; unresolved never merges with resolved; one specific category beats `other`; two specific categories give two dependencies and a third for unclassified evidence; named unresolved grouped per application and across configuration and source; `environment_variable` and `configuration_key` kept apart; grouping by place (same method twice, another method, no containing member, two masked key names, any reference unnamed); resolved-but-unreadable shared across applications; first finding decides order. Use `UT/Attribution/AttributionHarness.cs`
- [X] T012 [US1] Create `ATT/Dependencies/Classification.cs` returning a finding's own category: for now the pattern category for source findings and `other` for configuration findings (US2 completes it)
- [X] T013 [US1] Create `ATT/Dependencies/DependencyGrouper.cs`: takes every finding with its scopes, builds identity (Rules §4), settles one category per destination across the workspace (FR-004), computes status, and computes identifiers (data-model.md `ExternalDependency.id`; Rules §6), passing T011
- [X] T014 [US1] Restructure `ATT/Relationships.cs` and `ATT/Attributor.cs` into the order in plan.md "How a scan groups": first decide who has every finding, then ask the grouper for dependencies, then send dependencies, attributions and unassigned records; keep the all-or-none link limit
- [X] T015 [US1] Delete `ATT/DependencyIdentity.cs`, `SRC/Findings/GroupKey.cs`, `UT/Attribution/DependencyIdentityTests.cs` and `UT/Source/GroupKeyTests.cs`; remove `GroupKey` from `CORE/Protocol/SourceFinding.cs`, `SRC/Findings/SourceFindingFactory.cs`, `src/contracts/schemas/source-finding.schema.json`, its examples and the TypeScript test fakes (research R8); run `npm run contracts:generate`; also remove it from `UT/Attribution/AttributionHarness.cs` and `UT/ScanProtocolTests.cs`, and rewrite `Repeated_references_share_a_group_and_every_occurrence_is_kept` in `IT/SourceScanTests.cs` to group by dependency, checking each changed group against Rules §4

### Matching by setting name

- [X] T016 [P] [US1] Write failing tests in `UT/Attribution/SettingMatcherTests.cs` for Rules §5 and §8: JSON key path; XML `appSettings/K` and `connectionStrings/N`; case-insensitive whole path only; two environment files with different values; declaration in another application; declaration in a library file, included and not included; unresolved declaration; same, different and unclassified categories; two references of different categories to one unclassified setting; no application; matched evidence does not set status, label or order; link limit all or none
- [X] T017 [US1] Create `ATT/Dependencies/SettingMatcher.cs` implementing Rules §5, passing T016
- [X] T018 [US1] Use the matcher in `ATT/Relationships.cs`: emit matched findings in their own records with data-model.md `Attribution.matchedBySettingName`, count each match toward the limit, and feed their categories to the grouper

### Panel

- [X] T019 [P] [US1] Write failing tests in `tests/webview-unit/organise.test.ts` and `tests/webview-unit/dependency-entry.test.tsx` for [contracts/webview-dependency-view.md](contracts/webview-dependency-view.md): label and value from the first unmatched finding; "From configuration and source"; each row says Configuration or Source; own status shown when it differs; configuration kind and value per row; "Matched by setting name" with the key; the fixed note shown once; matched source rows still open; a dependency shared by two applications has the same label under both, while count, origin and rows differ
- [X] T020 [US1] Implement those in `WEB/organise.ts`, `WEB/DependencyEntry.tsx`, `WEB/ApplicationsView.tsx` and `WEB/text.ts`, passing T019

### End to end

- [X] T021 [US1] Create `FIX/` with the parts of [quickstart.md](quickstart.md) (Fixture) for grouping and matching, and `FIX/expected-dependencies.json`; no package references (`tests/scripts-unit/fixtures-policy.test.ts`)
- [X] T022 [US1] Write `IT/ClassificationScanTests.cs`: scanning `FIX/` gives exactly the expected dependencies, evidence and matches, and every invariant in data-model.md holds
- [X] T023 [US1] Update `tests/fixtures/attribution/expected-attribution.json` and `IT/AttributionScanTests.cs` for merged dependencies, checking each changed line against the Rules; update `tests/extension-integration/scan.test.ts` and `tests/extension-e2e/walking-skeleton.test.ts` where they expect the old grouping

**Checkpoint**: User Story 1 works end to end and can be demonstrated.

---

## Phase 4: User Story 2 — Recognise what kind of dependency each one is (P1)

**Goal**: Every dependency has exactly one of six categories, shown by colour and name, with the product where the evidence shows it.

**Independent test**: Scan a fixture with each category from configuration and code, plus ambiguous cases. Each has the expected category and product; ambiguous ones say "Other / Unclassified".

- [X] T024 [P] [US2] Write failing tests in `UT/Attribution/CategoryTests.cs` (the existing `ClassificationTests.cs` is about projects) for all 15 rows of Rules §1, including a general web client calling a storage host (Storage), `PaymentsUrl` versus `TermsOfServiceLink`, mail and ftp addresses, a `Host=` connection string with no database, and masked source values
- [X] T025 [US2] Complete `ATT/Dependencies/Classification.cs` to implement Rules §1, passing T024
- [X] T026 [P] [US2] Write failing tests in `UT/Attribution/ProductTests.cs` for every host, pattern, API and scheme in Rules §2, suffixes matching whole labels only, refinement (Azure SQL over SQL Server), disagreement giving no product, and `*.servicebus.windows.net` alone giving none
- [X] T027 [US2] Create `ATT/Dependencies/Products.cs` with the cloud host and product tables, returning data-model.md `ExternalDependency.product`; use its host categories in `Classification.cs` and set the product in `DependencyGrouper.cs`, passing T026
- [X] T028 [P] [US2] Write failing tests in `tests/webview-unit/dependency-entry.test.tsx`: category name for each of the six; fixed text for each product id; swatch hidden from screen readers; no product shows nothing
- [X] T029 [US2] Implement category names, product text and swatches in `WEB/DependencyEntry.tsx`, `WEB/text.ts` and `src/webview/src/styles.css`, using the theme variables and high-contrast outline in contracts/webview-dependency-view.md (Colours)
- [X] T030 [US2] Add the category and product cases of quickstart.md to `FIX/`, extend `FIX/expected-dependencies.json` and `IT/ClassificationScanTests.cs`; update any expectation in `tests/fixtures/attribution/expected-attribution.json` that changes

**Checkpoint**: User Stories 1 and 2 work.

---

## Phase 5: User Story 3 — Never expose secrets while combining evidence (P1)

**Goal**: Grouping, naming and identifiers never reveal anything that was masked.

**Independent test**: Scan fixtures seeded with canary secrets in values that group together. No canary appears in any dependency name, detail, identifier, evidence, panel, log or diagnostic.

- [X] T031 [P] [US3] Add tests to `UT/Attribution/DependencyGrouperTests.cs`: inputs differing only in user information, password, query string, fragment, token path segment or webhook path give one dependency with one identifier (spec FR-018); a canary in a key name, class name or reference default appears in no identity part
- [X] T032 [US3] Add canaries to `FIX/` in values that group together and in matched settings, update `FIX/expected-dependencies.json` to match, and extend `IT/SecretLeakTests.cs` to scan it and search all output, including dependency records and stderr
- [X] T033 [US3] Fix anything T031 or T032 finds, in `ATT/Dependencies/` or `CONF/Masking/`; masking rules must not be loosened. If nothing fails, record that in the task's commit

**Checkpoint**: No secret reaches any output.

---

## Phase 6: User Story 4 — Same identity from one scan to the next (P2)

**Goal**: Identifiers and order are unchanged when the dependency has not materially changed.

**Independent test**: Scan twice, then again after moving lines, adding a second reference and an unrelated dependency. Every existing identifier is unchanged.

- [X] T034 [P] [US4] Write `IT/IdentifierStabilityTests.cs`: copy `FIX/` to a temporary folder, scan, insert lines above references, add a second reference to an existing destination, add a second unnamed use in the same method and an unrelated dependency, scan again; every earlier identifier (dependencies and applications) is present unchanged. Also: changing a destination changes its identifier, and the copy's location does not affect identifiers
- [X] T035 [P] [US4] Extend `IT/ClassificationScanTests.cs`: 10 scans of `FIX/` give identical dependencies, attributions, identifiers and order (SC-005)
- [X] T036 [US4] Fix anything T034 or T035 finds, in `ATT/Dependencies/DependencyGrouper.cs`

**Checkpoint**: All four stories work.

---

## Phase 7: Polish and cross-cutting

- [X] T037 [P] Extend `UT/Attribution/LimitTests.cs` and `IT/ResilienceTests.cs`: the link limit with matched references; a scan cancelled before grouping lists findings under "Not yet organised"; cancellation within 2 s
- [X] T038 [P] Extend `IT/PerformanceTests.cs` so the generated 100-project, 2,000-file repository includes repeated destinations and setting reads, and still scans in under 60 s (SC-007)
- [X] T039 [P] Write `docs/dependency-classification.md` from the Rules and spec Assumptions: categories, colours, recognised hosts and products, normalisation, grouping, setting-name matching and every known limitation (FR-021)
- [X] T040 [P] Write `docs/adr/0005-dependency-classification.md` recording every row of plan.md "Changes to earlier decisions"
- [X] T041 [P] Update `docs/governance/architecture.md` for protocol 1.4 and grouping; correct statements in `docs/source-discovery.md`, `docs/application-attribution.md` and `src/extension/README.md` that no longer hold
- [X] T042 Add the launch configuration **Run OutboundLens (no other extensions, classification fixture)** to `.vscode/launch.json`
- [X] T043 Run every step of `specs/005-dependency-classification/quickstart.md`, including `npm run check`, `npm test`, `npm run package`, `npm run package:verify` and the checks by hand in light, dark and high-contrast themes; record results in `specs/005-dependency-classification/evidence/validation.md`, stating any step that was not run

---

## Dependencies and execution order

```text
Setup → Foundational → US1 → US2 → US3 → US4 → Polish
```

- **US1** needs the Foundational record shapes.
- **US2** completes the classification that US1 leaves minimal and adds to the view US1 changes, so it follows US1.
- **US3** and **US4** prove rules built in US1 and US2. T032 changes the shared fixture, so it comes before T034 and T035.
- Within US1: T007→T008 and T009→T010 are independent; T011→T013→T014→T015; T016→T017→T018 needs T010 and T014; T019→T020; T021→T022→T023 come last.

## Parallel opportunities

| When | Tasks that can run together |
|---|---|
| Foundational | T002, T003, T004 |
| Start of US1 | T007, T009, T011, T019 (tests in different files) |
| Start of US2 | T024, T026, T028 |
| After US2 | T031 alongside T032; then T034 alongside T035 |
| Polish | T037, T038, T039, T040, T041 |

Example for the start of US1:

```text
T007  destination normalisation tests    UT/Configuration/DestinationKeyTests.cs
T009  setting name tests                 UT/Source/ValueResolverTests.cs
T011  grouper tests                      UT/Attribution/DependencyGrouperTests.cs
T019  view tests                         tests/webview-unit/
```

## Implementation strategy

1. **MVP**: Setup, Foundational and US1. Configuration and code appear as one dependency. Configuration-only dependencies still say Other / Unclassified. Stop and check by hand.
2. Add US2 for categories, products and colours.
3. Add US3 and US4, which are mostly proof. Do not release without US3.
4. Polish and record the evidence.

Commit after each task or small group, with all tests passing at every checkpoint.
