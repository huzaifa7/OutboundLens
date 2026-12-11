---
description: "Task list for Feature 3: Application dependency attribution"
---

# Tasks: Application Dependency Attribution (Feature 3)

**Input**: Design documents from `specs/004-application-attribution/`: [plan.md](plan.md), [spec.md](spec.md), [research.md](research.md), [data-model.md](data-model.md), [contracts/](contracts/), [quickstart.md](quickstart.md)

**Tests**: Required (constitution Principle V, spec FR-025). In every phase, write the tests first and see them fail before implementing.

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
| `FIX/` | `tests/fixtures/attribution/` |

"Rules §n" means [contracts/attribution-rules.md](contracts/attribution-rules.md).

---

## Phase 1: Setup

- [X] T001 Create `ATT/OutboundLens.Analyzer.Attribution.csproj` (net10.0, references Core and Configuration only, `InternalsVisibleTo` the unit tests); add it to `src/analyzer/OutboundLens.Analyzer.slnx`; reference it from `src/analyzer/src/OutboundLens.Analyzer/OutboundLens.Analyzer.csproj` and `UT/OutboundLens.Analyzer.UnitTests.csproj`; add `InternalsVisibleTo` for it in `CONF/OutboundLens.Analyzer.Configuration.csproj`; regenerate every affected `packages.lock.json` with `dotnet restore --force-evaluate`
- [X] T002 Extend `tests/scripts-unit/scope-guard.test.ts`: `ATT/` never references Roslyn, `Microsoft.Build`, `Assembly.Load`, `ProcessStartInfo` or `Process.Start` (spec FR-008)

---

## Phase 2: Foundational (blocks every story)

### Shared helpers

- [X] T003 [P] Write failing tests in `UT/Configuration/ProjectXmlTests.cs` for a shared project-file loader: DTD, over 5 MB and malformed XML give nothing; literal relative paths resolve; paths with `$(`, `@(`, drive letters or leaving the root are rejected
- [X] T004 Move the XML loading and path resolution from `SRC/Projects/ProjectReader.cs` into `CONF/Files/ProjectXml.cs` and use it from `ProjectReader` (research R2); `UT/Source/ProjectModelTests.cs` must pass unchanged
- [X] T005 Move the destination normalisation from `SRC/Findings/GroupKey.cs` into `CONF/Masking/DestinationKey.cs` and call it from `GroupKey` (research R5); `UT/Source/GroupKeyTests.cs` must pass unchanged

### Wider test-project rule (changes Features 1 and 2)

- [X] T006 [P] Write failing tests in `UT/Configuration/TestProjectDetectorTests.cs` for spec FR-003a and research R11: test package from the nearest `Directory.Build.props`; `GlobalPackageReference` in the nearest `Directory.Packages.props`; legacy test project type GUID; a conditional package in a shared file changes nothing; a shared file above the workspace folder is not read; in `UT/Configuration/WorkspaceWalkerTests.cs`, such a project's files are skipped
- [X] T007 Extend `CONF/Files/TestProjectDetector.cs`, and its callers in `CONF/Files/WorkspaceWalker.cs` and `SRC/Projects/ProjectReader.cs`, to pass T006; all existing configuration and source tests must still pass

### Contracts and protocol 1.3

- [X] T008 [P] Add the valid and invalid examples listed in `contracts/analyzer-attribution-protocol.md` (Conformance) under `src/contracts/examples/`, plus `host/scanResults` with the new arrays; delete the Feature 0 examples for `application`, `external-dependency` and `attribution`
- [X] T009 [P] Rewrite `src/contracts/schemas/application.schema.json` with `additionalProperties: false`, implementing data-model.md `Application.id`, `Application.name`, `Application.kind`, `Application.workspaceFolder`, `Application.projectPath` and `Application.rule`
- [X] T010 [P] Create `src/contracts/schemas/review-project.schema.json`, implementing data-model.md `ReviewProject.id`, `ReviewProject.name`, `ReviewProject.workspaceFolder`, `ReviewProject.projectPath` and `ReviewProject.reason`
- [X] T011 [P] Rewrite `src/contracts/schemas/external-dependency.schema.json`, implementing data-model.md `ExternalDependency.id`, `ExternalDependency.origin`, `ExternalDependency.category` and `ExternalDependency.unresolved`
- [X] T012 [P] Rewrite `src/contracts/schemas/attribution.schema.json`, implementing data-model.md `Attribution.applicationId`, `Attribution.dependencyId`, `Attribution.via`, `Attribution.library` and `Attribution.findingIds`
- [X] T013 [P] Create `src/contracts/schemas/unassigned.schema.json`, implementing data-model.md `Unassigned.dependencyId`, `Unassigned.status`, `Unassigned.reason`, `Unassigned.project` and `Unassigned.findingIds`
- [X] T014 Add the five batch arrays to `src/contracts/schemas/analyzer-notification.schema.json`, data-model.md `ScanSummary.applicationCount` to `scan-summary.schema.json`, and the five required arrays on `host/scanResults` to `webview-message.schema.json`; set protocol 1.3 in `src/contracts/src/index.ts`; delete `source-evidence.schema.json` and its examples if nothing refers to it (research R8); run `npm run contracts:generate`; add empty arrays where the extension and Webview now fail to type-check
- [X] T015 [P] Write failing tests in `UT/ScanProtocolTests.cs`: `scanWorkspace` runs configuration, source, then attribution; attribution batches follow all findings, hold at most 100 of each array and stay under 1 MiB; `findingCount` excludes them; `applicationCount` matches; `scanConfiguration` is unchanged
- [X] T016 Implement the protocol in `CORE/`: records in new files under `Protocol/` for `Application`, `ReviewProject`, `ExternalDependency`, `Attribution` and `Unassigned`; `IAttributor` in `Scanning/IAttributor.cs`; the new arrays in `Scanning/BatchingScanSink.cs` and `Protocol/AnalyzerNotification.cs`; keep the findings sent so they can be passed to the attributor; `ApplicationCount` in `Protocol/ScanSummary.cs`; version 1.3 in `Protocol/ProtocolVersions.cs`; serializer entries in `Protocol/ProtocolJsonContext.cs`; call order in `RequestDispatcher.cs`; wire a stub `ATT/Attributor.cs` in `src/analyzer/src/OutboundLens.Analyzer/Program.cs`

### Passing results to the panel

- [X] T017 [P] Write failing tests in `tests/extension-unit/analyzer-scan.test.ts`: the new arrays are delivered; a record naming an unsent application, dependency or finding, or a wrong `applicationCount`, is `analyzer.malformed_output`
- [X] T018 Implement those checks in `src/extension/src/analyzer/analyzer-client.ts`
- [X] T019 [P] Write failing tests in `tests/extension-unit/scan-controller.test.ts` and `tests/extension-unit/host-session.test.ts`: the new arrays are held, forwarded, appended and reset with the findings
- [X] T020 Implement them in `src/extension/src/scan/scan-controller.ts` and `src/extension/src/panel/host-session.ts`
- [X] T021 Hold the new arrays in `WEB/scan-state.ts`, with a failing test first in `tests/webview-unit/App.test.tsx`

**Checkpoint**: `npm run check` and all tests pass; a scan returns the same findings as before and no applications.

---

## Phase 3: User Story 1 — See which applications the repository contains (P1) 🎯 MVP

**Goal**: Every deployable application is listed with its type, project path and reason; libraries, tests and tooling are not.

**Independent Test**: Scan `FIX/`; the applications equal those in `FIX/expected-attribution.json`.

### Tests

- [X] T022 [US1] Create `FIX/` with one project for every row of rules §2 that gives an application, library, test or tooling result except `tool.automation`, plus a runnable sample, and `FIX/expected-attribution.json` listing the applications; add the fixture to `EXPECTED_FIXTURES` in `tests/scripts-unit/fixtures-policy.test.ts`. Use project properties only (for example `IsTestProject`, `AzureFunctionsVersion`), because that file forbids `<PackageReference>` in fixtures; package-based cases are covered by T006, T023 and T024 in temporary folders
- [X] T023 [P] [US1] Write failing tests in `UT/Attribution/ProjectFactsTests.cs` for rules §1: SDK forms, own value over inherited, only the nearest shared files, conditions and `$(` marked uncertain, shared packages and `GlobalPackageReference`, imports noted, `Directory.Build.targets` setting `OutputType`
- [X] T024 [P] [US1] Write failing tests in `UT/Attribution/ClassificationTests.cs`: for every row of rules §2, including 6a, 7a and 16a, one case that matches and one that does not, creating package-based cases (including `tool.automation`) in temporary folders; first match wins; project and folder names never decide
- [X] T025 [P] [US1] Write the failing test `IT/AttributionScanTests.cs`: run the real process over `FIX/` and compare applications with the expected file; extend `IT/ScanRunner.cs` to collect the new arrays
- [X] T026 [P] [US1] Write failing tests in `tests/webview-unit/applications-view.test.tsx`: an **Applications (n)** section with name, type, project path and reason as text; "No applications found." when there are none; keyboard operable

### Implementation

- [X] T027 [US1] Implement `ATT/Projects/ProjectFacts.cs` and `ATT/Projects/ProjectFactsReader.cs` using `CONF/Files/ProjectXml.cs`, to pass T023
- [X] T028 [US1] Implement `ATT/Classification/Classifier.cs` and `ATT/Classification/Signals.cs` (the lists in research R10) to pass T024
- [X] T029 [US1] Implement `ATT/Attributor.cs`: walk project and shared files in every workspace folder, classify, and send applications in rules §7 order, filling data-model.md `Application.id`, `Application.name`, `Application.kind`, `Application.workspaceFolder`, `Application.projectPath`, `Application.rule` and `ScanSummary.applicationCount`; report progress at least every 250 ms and honour cancellation
- [X] T030 [US1] Create `WEB/ApplicationsView.tsx` with fixed text for each type and rule, and show it above the existing lists in `WEB/ResultsList.tsx`; styles in `src/webview/src/styles.css`

**Checkpoint**: Scanning `FIX/` lists exactly the expected applications. This is demonstrable on its own.

---

## Phase 4: User Story 2 — See what each application depends on (P1)

**Goal**: Each application shows the dependencies found in its own and included files, with openable evidence; the old lists are gone.

**Independent Test**: Scan `FIX/`; every dependency from application files appears under the right application and no other.

Library findings are reported as unattributed until Phase 5.

### Tests

- [X] T031 [US2] Add to `FIX/`: two applications with their own configuration and code sharing one destination; the same unresolved setting name in both; a file one includes by name and one by wildcard with an `Exclude`; extend `FIX/expected-attribution.json` with relationships
- [X] T032 [P] [US2] Write failing tests in `UT/Attribution/OwnershipTests.cs` for rules §4: nearest project folder; two projects in a folder; an F# or VB project stops the search; `Compile Remove` ignored; literal and wildcard includes with `Exclude`; uncertain items ignored; includes across workspace folders; test projects own nothing
- [X] T033 [P] [US2] Write failing tests in `UT/Attribution/DependencyIdentityTests.cs` for rules §6 and spec FR-017/FR-017a: same destination in two applications is one dependency; configuration and source never merge; unresolved names are separate per application, and per project when unassigned; several references; unnamed reference stands alone
- [X] T034 [P] [US2] Write failing tests in `UT/Attribution/AttributionTests.cs`: own and included findings; own preferred over included; an application including a file owned by a tooling or needs-review project gets it; relationship records split by `via` and every 100 findings; unassigned records carry the ownership reasons of rules §5 and the project concerned, and library findings carry `library_not_referenced` until US3
- [X] T035 [P] [US2] Add to `IT/AttributionScanTests.cs` the data-model.md invariants: every finding is attributed or unassigned and never both; no record refers to anything unsent; no record connects two applications or two projects, or concerns classes or methods (FR-021). Also assert that each finding's status is the one expected without attribution, and that a dependency is `unresolved` exactly when its findings are (FR-016)
- [X] T036 [P] [US2] Write failing tests in `tests/webview-unit/organise.test.ts`: records and findings become applications with dependencies and evidence; the label comes from the first finding; findings with no record are "not yet organised"
- [X] T037 [P] [US2] Port every assertion in `tests/webview-unit/results-list.test.tsx`, `source-references.test.tsx` and `group-source.test.ts` into `tests/webview-unit/dependency-entry.test.tsx` and `applications-view.test.tsx` per `contracts/webview-application-view.md`, including "Declared at", opening a source location by keyboard, the fixed note, dependency counts, "No dependencies found." and **Not yet organised** after cancellation; add that an application, library or project name containing HTML markup is shown as plain text (FR-022)

### Implementation

- [X] T038 [P] [US2] Implement `ATT/Ownership/IncludeMatcher.cs` (research R12): `*`, `?` and `**` matched against the walk's file list only
- [X] T039 [US2] Implement `ATT/Ownership/FileOwnership.cs` to pass T032
- [X] T040 [P] [US2] Implement `ATT/DependencyIdentity.cs` using `CONF/Masking/DestinationKey.cs`, filling data-model.md `ExternalDependency.id`, `ExternalDependency.origin`, `ExternalDependency.category` and `ExternalDependency.unresolved`
- [X] T041 [US2] In `ATT/Attributor.cs`, attribute every finding and send dependencies, then records, filling data-model.md `Attribution.applicationId`, `Attribution.dependencyId`, `Attribution.via`, `Attribution.findingIds`, `Unassigned.dependencyId`, `Unassigned.status`, `Unassigned.reason`, `Unassigned.project` and `Unassigned.findingIds`; set `several_projects_in_folder`, `no_owning_project`, `project_needs_review` and `tooling_project`, and until T051 give every library finding `library_not_referenced`
- [X] T042 [US2] Implement `WEB/organise.ts` to pass T036
- [X] T043 [US2] Create `WEB/DependencyEntry.tsx` with everything the old lists showed (spec FR-018a)
- [X] T044 [US2] In `WEB/ApplicationsView.tsx` and `WEB/ResultsList.tsx`: dependencies per application, **Unattributed** and **Not yet organised** sections and the fixed note; remove `WEB/SourceReferences.tsx`, `WEB/group-source.ts` and their old tests once T037 passes
- [X] T045 [US2] Change the status announcement in `WEB/scan-state.ts` to the form in the view contract
- [X] T046 [US2] Update `tests/extension-integration/scan.test.ts` and `tests/extension-e2e/walking-skeleton.test.ts` for the new results, keeping the existing masking and navigation assertions

**Checkpoint**: `npm test` passes; the panel is organised by application.

---

## Phase 5: User Story 3 — Handle dependencies in shared libraries honestly (P1)

**Goal**: Library dependencies reach the applications that reference the library, marked "Through …"; otherwise they are shared or unattributed.

**Independent Test**: Scan the library part of `FIX/`; each dependency is under exactly the expected applications, or shared or unattributed.

### Tests

- [X] T047 [US3] Add to `FIX/`: a library used by two of three applications; a library reached through another; one nothing references; one referenced only by a test project and another library; a library with `appsettings.json` that one application includes; a reference cycle; extend the expected file
- [X] T048 [P] [US3] Write failing tests in `UT/Attribution/LibraryTests.cs` for rules §3 and §5: direct and indirect references; not passed through an application, tooling or needs-review project; each reference exception; package and binary references ignored; missing reference diagnostic; library configuration not passed on; shared only with two or more direct non-test referrers; library name chosen when several apply
- [X] T049 [P] [US3] Write failing tests in `tests/webview-unit/applications-view.test.tsx` for "Through *name*" and the **Shared (n)** section with its reason

### Implementation

- [X] T050 [US3] Implement `ATT/Ownership/LibraryReach.cs`, following cycles once
- [X] T051 [US3] In `ATT/Attributor.cs`, attribute library findings and set shared or unattributed, filling data-model.md `Attribution.library` and `Unassigned.reason` for `library_shared`, `library_not_referenced` and `library_configuration`
- [X] T052 [US3] Add `scan.project_reference_missing` to `CONF/ScanDiagnostics.cs` with fixed text, a test in `UT/Configuration/DiagnosticTests.cs` first, and send it from `ATT/Attributor.cs`
- [X] T053 [US3] Show "Through *name*" in `WEB/DependencyEntry.tsx` and the **Shared** section in `WEB/ApplicationsView.tsx`

**Checkpoint**: All three P1 stories work together.

---

## Phase 6: User Story 4 — Review what could not be decided (P2)

**Goal**: Projects needing review and unassigned dependencies are listed with reasons.

**Independent Test**: Scan the review part of `FIX/`; each case is listed with its reason and nothing is silently dropped.

### Tests

- [X] T054 [US4] Add to `FIX/`, again without package references: one project for every needs-review row of rules §2 (including an unreadable one), two projects in one folder, a file outside any project, a tooling project holding a dependency, and a root-level `appsettings.json`; extend the expected file
- [X] T055 [P] [US4] Write failing tests in `UT/Attribution/ReviewTests.cs`: each review reason; each unassigned reason and the order of precedence in rules §5, including a file that no project owns and only a tooling or needs-review project includes; an unreadable project gives a diagnostic and a partial scan
- [X] T056 [P] [US4] Write failing tests in `tests/webview-unit/review-view.test.tsx`: **Projects needing review (n)** and **Unattributed (n)** show fixed text for every reason in data-model.md, and the project name; spec User Story 4 scenarios 1–7

### Implementation

- [X] T057 [US4] In `ATT/Attributor.cs`, send review projects, filling data-model.md `ReviewProject.id`, `ReviewProject.name`, `ReviewProject.workspaceFolder`, `ReviewProject.projectPath` and `ReviewProject.reason`, and adjust `Unassigned.reason` where T055 shows a gap
- [X] T058 [US4] Add `scan.project_unreadable` to `CONF/ScanDiagnostics.cs`, with its test in `UT/Configuration/DiagnosticTests.cs`, send it from `ATT/Attributor.cs` and mark the scan partial
- [X] T059 [US4] Add the review section and reason text in `WEB/ApplicationsView.tsx` and a new `WEB/reasons.ts`

**Checkpoint**: Every finding of a scan is visible under an application, shared or unattributed, with reasons.

---

## Phase 7: Polish and cross-cutting

- [X] T060 Write failing tests in `UT/Attribution/LimitTests.cs` for spec FR-010a and User Story 4 scenario 8: all links or none per finding, everything after the first that does not fit, one diagnostic, partial state; use a small limit set by the test, and assert that the default is 100,000
- [X] T061 Implement the link limit in `ATT/Attributor.cs`, 100,000 by default and settable by tests, and `scan.attribution_limit_reached` in `CONF/ScanDiagnostics.cs`
- [X] T062 [P] Add to `IT/AttributionScanTests.cs`: identical output across 10 runs (SC-006), and a two-folder workspace
- [X] T063 [P] Add to `IT/PerformanceTests.cs`: a generated 100-project, 2,000-file workspace with wildcard includes scans in under 60 s (SC-007), and cancellation during attribution ends within 2 s
- [X] T064 [P] Add to `IT/SecretLeakTests.cs` and `IT/ResilienceTests.cs`: canaries in project properties, package versions and shared files never appear in any output; DTD, oversized, deeply nested and malformed project files do not stop the scan
- [X] T065 [P] Write `docs/application-attribution.md`: classification and attribution rules in plain language, the library lists, every reason, and the limitations in the spec's Assumptions (FR-024)
- [X] T066 [P] Update `docs/configuration-discovery.md` and `docs/source-discovery.md` (wider test rule; results are now organised by application), `README.md` and `src/extension/README.md`
- [X] T067 [P] Write `docs/adr/0004-application-attribution.md` covering the table "Changes to earlier decisions" in plan.md, and update `docs/governance/architecture.md`
- [X] T068 [P] Add a launch configuration for `tests/fixtures/attribution` with other extensions disabled to `.vscode/launch.json`
- [X] T069 Run `npm run check`, `npm run build`, `npm test`, `npm run package`, `npm run package:verify` and `dotnet format --verify-no-changes`; record results, the VSIX size and the logged activation time in `specs/004-application-attribution/evidence/validation.md`
- [X] T070 Maintainer performs the "By hand" steps in [quickstart.md](quickstart.md); record the outcome in `specs/004-application-attribution/evidence/validation.md` (delegated to Claude on 2026-12-10)

---

## Dependencies and order

```text
Setup (T001–T002) → Foundational (T003–T021) → US1 (T022–T030) → US2 (T031–T046) ─┬→ US3 (T047–T053) ─┬→ Polish (T060–T070)
                                                                                  └→ US4 (T054–T059) ─┘
```

- US2 needs the classification from US1.
- US3 and US4 both need US2 and are independent of each other, but both edit `ATT/Attributor.cs` and `WEB/ApplicationsView.tsx`, so do them one after the other.
- Within a story: fixture, then tests, then implementation.
- T007 changes what configuration and source discovery scan; finish it before writing fixtures.

## Parallel opportunities

| Phase | Can run together |
|---|---|
| Foundational | T003 and T006; schemas T009–T013 with examples T008; later T015, T017, T019 |
| US1 | T023, T024, T025, T026 |
| US2 | T032–T037; then T038 and T040 |
| US3 | T048 and T049 |
| US4 | T055 and T056 |
| Polish | T062–T068 |

## Implementation strategy

1. **MVP**: Setup, Foundational and US1. The panel lists the repository's applications above today's results.
2. **Core value**: US2 moves dependencies under their applications.
3. **Merge point**: after US3. Merging earlier would show library dependencies as unattributed.
4. US4 and Polish complete the feature.
