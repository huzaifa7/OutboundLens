---
description: "Task list for Feature 2: Production source-code discovery"
---

# Tasks: Production Source-Code Discovery (Feature 2)

**Input**: Design documents from `specs/003-source-code-discovery/`: [plan.md](plan.md), [spec.md](spec.md), [research.md](research.md), [data-model.md](data-model.md), [contracts/](contracts/), [quickstart.md](quickstart.md)

**Tests**: Required (constitution Principle V, spec FR-007 and FR-026). In every phase, write the tests first and see them fail before implementing.

## Format: `[ID] [P?] [Story] Description`

- **[P]**: can run in parallel (different files, no dependency on an unfinished task)
- **[Story]**: US1–US6, matching the user stories in spec.md

## Path shorthand

| Short | Path |
|---|---|
| `SRC/` | `src/analyzer/src/OutboundLens.Analyzer.Source/` |
| `CORE/` | `src/analyzer/src/OutboundLens.Analyzer.Core/` |
| `CONF/` | `src/analyzer/src/OutboundLens.Analyzer.Configuration/` |
| `UT/` | `tests/analyzer-unit/OutboundLens.Analyzer.UnitTests/` |
| `IT/` | `tests/analyzer-integration/OutboundLens.Analyzer.IntegrationTests/` |
| `FIX/` | `tests/fixtures/source-discovery/` |

---

## Phase 1: Setup

- [ ] T001 Add `Microsoft.CodeAnalysis.CSharp` 5.12.0 to `Directory.Packages.props` and a NuGet row to `docs/dependencies.md` (research R1; re-check licence, deprecation and advisories on the day)
- [ ] T002 Update `tests/scripts-unit/scope-guard.test.ts` per research R11: allow `Microsoft.CodeAnalysis` only in the Source project and `Directory.Packages.props`; allow method `scanWorkspace`; apply the network and environment bans after removing string literals and comments; forbid `Assembly.Load`, `Microsoft.Build`, `MSBuildWorkspace` and `GeneratorDriver` in `SRC/`
- [ ] T003 Create `SRC/OutboundLens.Analyzer.Source.csproj` (net10.0, references Core, Configuration and Roslyn, `InternalsVisibleTo` the unit tests); add it to `src/analyzer/OutboundLens.Analyzer.slnx`; reference it from `src/analyzer/src/OutboundLens.Analyzer/OutboundLens.Analyzer.csproj` and `UT/OutboundLens.Analyzer.UnitTests.csproj`; add `InternalsVisibleTo` for it in `CONF/OutboundLens.Analyzer.Configuration.csproj`; regenerate every affected `packages.lock.json` with `dotnet restore --force-evaluate`

---

## Phase 2: Foundational (blocks every story)

### Contracts and protocol 1.2

- [ ] T004 [P] Add valid and invalid examples under `src/contracts/examples/` for the `scanWorkspace` request, a batch with `sourceFindings`, a summary with `sourceFilesFound`, `source-finding` records, `webview/openSource` and `host/scanResults` with `sourceFindings`, as listed in `contracts/analyzer-workspace-scan-protocol.md` (Conformance) and `contracts/webview-source-messages.md`
- [ ] T005 Create `src/contracts/schemas/source-finding.schema.json` with `additionalProperties: false`, implementing data-model.md `SourceFinding.id`, `SourceFinding.groupKey`, `SourceFinding.status`, `SourceFinding.category`, `SourceFinding.literalType`, `SourceFinding.label`, `SourceFinding.maskedValue`, `SourceFinding.patternId`, `SourceFinding.api`, `SourceFinding.location`, `SourceFinding.declaredAt`, `SourceFinding.workspaceFolder`, `SourceFinding.containingType`, `SourceFinding.containingMember`, `SourceFinding.isLocal`, `SourceFinding.isGitIgnored` and `SourceFinding.reference`
- [ ] T006 Extend `src/contracts/schemas/analyzer-request.schema.json` (`scanWorkspace`), `analyzer-notification.schema.json` (optional `batch.sourceFindings`), `scan-summary.schema.json` (data-model.md `ScanSummary.sourceFilesFound`) and `webview-message.schema.json` (`webview/openSource`; required `sourceFindings` in `host/scanResults`); set the protocol version to 1.2 in `src/contracts/src/index.ts`; run `npm run contracts:generate`; add `sourceFindings: []` where the extension and Webview now fail to type-check
- [ ] T007 [P] Write failing tests in `UT/ScanProtocolTests.cs`: `scanWorkspace` runs configuration then source; batches hold at most 100 source findings and stay under 1 MiB; `findingCount` counts both; the 10,000 limit is shared and yields one `result_limit_reached`; `scanConfiguration` is unchanged
- [ ] T008 Implement the protocol in `CORE/`: new `Protocol/SourceFinding.cs`; `ISourceScanner` and `IScanSink.Add(SourceFinding)` in `Scanning/IConfigurationScanner.cs`; source findings in `Scanning/BatchingScanSink.cs`; `SourceFilesFound` in `Protocol/ScanSummary.cs`, with the summary counts covering configuration and source (data-model.md `ScanSummary.filesAnalysed`, `ScanSummary.filesSkipped`, `ScanSummary.filesFailed`, `ScanSummary.findingCount`); version 1.2 in `Protocol/ProtocolVersions.cs`; serializer entries in `Protocol/ProtocolJsonContext.cs`; `scanWorkspace` with a shared finding budget and merged summary in `RequestDispatcher.cs`; wire a stub `SRC/SourceScanner.cs` in `src/analyzer/src/OutboundLens.Analyzer/Program.cs`

### File access and projects

- [ ] T009 Make the walk in `CONF/Files/WorkspaceWalker.cs` reusable: take a file-matching function and a directory-exclusion function, keeping configuration behaviour identical (`UT/Configuration/WorkspaceWalkerTests.cs` must pass unchanged)
- [ ] T010 [P] Write failing tests in `UT/Source/ProjectModelTests.cs` for research R4: file ownership by nearest project; files with no project; `ImplicitUsings` for the base, Web and Worker SDKs, including from `Directory.Build.props`; `<Using Include>`; `<ProjectReference>`; literal `<Compile Include>` inside the folder, and rejected outside it; a malformed or DTD-bearing project file is ignored safely
- [ ] T011 Implement `SRC/Projects/ProjectModel.cs` and `SRC/Projects/ProjectReader.cs` (XML only, DTDs prohibited, never evaluated) to pass T010
- [ ] T012 Implement `SRC/Analysis/CompilationBuilder.cs` (research R2): parse with no preprocessor symbols, one compilation per project with the core library as the only metadata reference, project references as compilation references, cycles ignored; tests in `UT/Source/CompilationBuilderTests.cs`

**Checkpoint**: `npm run check` and the existing tests pass; a `scanWorkspace` request returns the configuration results and no source findings.

---

## Phase 3: User Story 1 — Find external dependencies in production code (P1) 🎯 MVP

**Goal**: Every catalogued reference is listed with category, file, line, containing class/method and destination or "unresolved".

**Independent Test**: Scan `FIX/`; the source findings equal `FIX/expected-source-findings.json`.

**Do not merge or release this phase without Phase 4.** Every value goes through masking from the first pattern.

### Tests

- [ ] T013 [P] [US1] Create the fixture `FIX/` (no `PackageReference`): production code with at least one use of every pattern in `contracts/source-discovery-rules.md` §3, constants, `readonly` fields, once-assigned locals, a broker list naming several endpoints, interpolation, top-level statements, `GetAsync(url)`, `new HttpClient()` and a repository class named `SqlConnection`; write `FIX/expected-source-findings.json`; add the fixture to `EXPECTED_FIXTURES` in `tests/scripts-unit/fixtures-policy.test.ts`
- [ ] T014 [P] [US1] Write failing tests in `UT/Source/ValueResolverTests.cs` for spec FR-011/FR-012 and research R5: literals (escaped, verbatim, raw, multiline), a call split across lines (location is the destination argument, or the call if there is none), constants across files, `readonly` fields (including assigned in a constructor or another partial part → unresolved), locals (reassigned or `ref` → unresolved), `new Uri(…)`, interpolation and concatenation with literal and variable hosts, configuration-key and environment-variable names
- [ ] T015 [P] [US1] Write failing tests in `UT/Source/TypeEstablishmentTests.cs` for research R3: using directive, global using, implicit using, alias, fully qualified, target-typed `new`; repository type with the same name → not reported; namespace not named → inferred with a literal, not reported without one
- [ ] T016 [P] [US1] Write failing tests, one detecting and one non-detecting case per HTTP pattern, in `UT/Source/Patterns/HttpPatternTests.cs`
- [ ] T017 [P] [US1] The same for database patterns in `UT/Source/Patterns/DatabasePatternTests.cs`
- [ ] T018 [P] [US1] The same for messaging patterns in `UT/Source/Patterns/MessagingPatternTests.cs`, including that a broker list gives one finding per endpoint, all at the same location
- [ ] T019 [P] [US1] The same for caching and storage patterns in `UT/Source/Patterns/CacheStoragePatternTests.cs`
- [ ] T020 [P] [US1] Write failing tests in `UT/Source/NamedLiteralTests.cs` for spec FR-009 and rules §5: endpoint-like names, category from the address, not repeated when a pattern already uses the literal (including from another file), inbound names ignored
- [ ] T021 [P] [US1] Write failing tests in `UT/Source/ContainingMemberTests.cs` for spec User Story 1 scenarios 2 and 3: method, constructor, property, local function and nested type are named; top-level statements and field initialisers omit the member
- [ ] T022 [P] [US1] Write the failing test `IT/SourceScanTests.cs`: run the real process over `FIX/` and compare with `expected-source-findings.json`; extend `IT/ScanRunner.cs` for `scanWorkspace`

### Analyzer

- [ ] T023 [US1] Define the catalogue in `SRC/Catalogue/CatalogEntry.cs` and `SRC/Catalogue/PatternCatalogue.cs` with every row of rules §3 except `literal.named`
- [ ] T024 [US1] Implement `SRC/Analysis/TypeEstablisher.cs` (research R3) to pass T015
- [ ] T025 [US1] Implement `SRC/Analysis/ValueResolver.cs` (research R5) to pass T014; variable parts become the Feature 1 `<…>` reference form
- [ ] T026 [US1] Implement `SRC/Analysis/PatternMatcher.cs`: constructions, invocations, assignments and registration lambdas; read only the destination argument; apply the "Non-literal" column and rules §4 status table
- [ ] T027 [US1] Implement `SRC/Analysis/ContainingMember.cs` for data-model.md `SourceFinding.containingType` and `SourceFinding.containingMember`
- [ ] T028 [US1] Move the masking dispatch from `CONF/Masking/FindingFactory.cs` into `CONF/Masking/EndpointMasker.cs` so both factories use it (no behaviour change)
- [ ] T029 [US1] Implement `SRC/Findings/SourceFindingFactory.cs`: build a `ConfigEntry` per research R6, run `ValueRecognizer` and `EndpointMasker`, mask type, member and reference names, and fill data-model.md `SourceFinding.id`, `SourceFinding.label`, `SourceFinding.maskedValue`, `SourceFinding.literalType`, `SourceFinding.api`, `SourceFinding.reference`, `SourceFinding.isLocal`, `SourceFinding.declaredAt`; set `SourceFinding.groupKey` to the id until T053; add the rule to `tests/scripts-unit/scope-guard.test.ts` that `new SourceFinding` appears only in this file
- [ ] T030 [US1] Implement `SRC/Analysis/NamedLiteralFinder.cs` to pass T020, using the locations consumed by `PatternMatcher` across all projects
- [ ] T031 [US1] Implement `SRC/SourceScanner.cs`: walk `.cs` files, build projects and compilations, run matcher then named literals, sort by folder, path, line, column, apply Git-ignore marks with `GitIgnoreProbe`, report progress at least every 250 ms, count `sourceFilesFound`

### Extension and Webview

- [ ] T032 [P] [US1] Write failing tests in `tests/extension-unit/analyzer-scan.test.ts` and `scan-controller.test.ts`: sends `scanWorkspace`, counts source findings in the count check, holds and publishes them, resets them on a new scan
- [ ] T033 [P] [US1] Write failing tests in `tests/webview-unit/source-references.test.tsx` per `contracts/webview-source-messages.md` (View): section, fixed note, category, status text, tags, occurrence details, folder name when there is more than one folder, text-node rendering, empty state only when both file counts are zero
- [ ] T034 [US1] Update `src/extension/src/analyzer/analyzer-client.ts`, `src/extension/src/scan/scan-controller.ts` and the progress title in `src/extension/src/extension.ts` to pass T032
- [ ] T035 [US1] Create `src/webview/src/results/SourceReferences.tsx` (one entry per finding for now, showing the folder name in a multi-folder workspace); wire it in `src/webview/src/results/ResultsList.tsx`, `scan-state.ts` (state, announcements) and `App.tsx`; styles in `src/webview/src/styles.css`

**Checkpoint**: Scanning `FIX/` in the Extension Development Host lists the expected source references.

---

## Phase 4: User Story 5 — Never expose secrets found in code (P1)

**Goal**: No secret from source appears anywhere.

**Independent Test**: Canary scan of `FIX/` finds no canary in results, panel, logs or diagnostics.

- [ ] T036 [P] [US5] Add `FIX/Secrets/` seeding `OUTBOUNDLENS_CANARY_SECRET_9f3c` in every place listed in spec SC-005, keeping `expected-source-findings.json` current
- [ ] T037 [P] [US5] Write tests in `UT/Source/SourceMaskingTests.cs`: connection strings, URL user information, query and token paths, webhooks, interpolated secrets, unparseable literal → `***` and inferred, secret-like type, member and key names, second arguments never read
- [ ] T038 [US5] Extend `IT/SecretLeakTests.cs` to run `scanWorkspace` over `FIX/` with canary environment variables set and assert no canary on stdout or stderr
- [ ] T039 [US5] Fix whatever T037 and T038 expose in `SRC/Findings/SourceFindingFactory.cs`; never weaken a Feature 1 masking rule

---

## Phase 5: User Story 3 — Only production code is reported (P1)

**Goal**: Nothing from tests, generated code, build output, vendor folders, comments or unrelated strings.

**Independent Test**: A fixture with patterns in every excluded place yields no finding from any of them.

- [ ] T040 [P] [US3] Add seeds to `FIX/`: a test project (`<IsTestProject>true</IsTestProject>`), `tests/` and `X.UnitTests/` folders, a file with `[Fact]` in a production project, a production `ConnectionTest.cs` with no tests (must be reported), `.g.cs`, `.designer.cs`, `<auto-generated` and `[GeneratedCode]` cases, `bin/`, `vendor/`, URLs in comments, XML docs, log and exception messages, and a file linked from a test folder by a production project
- [ ] T041 [P] [US3] Write failing tests in `UT/Source/ExclusionTests.cs`, one per row of rules §2 and per item of rules §6
- [ ] T042 [US3] Implement `SRC/Selection/SourceSelection.cs` (test directories, test projects with the linked-file exception, generated file names and headers, test-framework attributes) and use it in `SRC/SourceScanner.cs`
- [ ] T043 [US3] Skip `[GeneratedCode]` types and members, and the inbound `UseUrls` and `ListenAnyIP` calls, in `SRC/Analysis/PatternMatcher.cs` and `NamedLiteralFinder.cs`

---

## Phase 6: User Story 2 — Open the code behind a finding (P1)

**Goal**: One action takes the developer from a listed reference to its line and column.

**Independent Test**: Every occurrence opens at its recorded location using only the keyboard.

- [ ] T044 [P] [US2] Write failing tests in `tests/extension-unit/open-source.test.ts` and `message-router.test.ts` for every row of "Host handling of `webview/openSource`" in `contracts/webview-source-messages.md`, including that no path is logged
- [ ] T045 [P] [US2] Add failing tests to `tests/webview-unit/source-references.test.tsx`: each occurrence is a keyboard-operable button posting `webview/openSource` with ids only; "Declared at" button when `declaredAt` exists
- [ ] T046 [P] [US2] Add a failing test to `tests/extension-integration/scan.test.ts` that scans a fixture, injects `webview/openSource` and asserts the active editor's file, line and column
- [ ] T047 [US2] Create `src/extension/src/scan/open-source.ts`; keep the scanned folder paths in `scan-controller.ts`; inject the editor calls (`openTextDocument`, `showTextDocument`) from `extension.ts`
- [ ] T048 [US2] Route `webview/openSource` in `src/extension/src/panel/message-router.ts` and `host-session.ts`
- [ ] T049 [US2] Add the buttons to `src/webview/src/results/SourceReferences.tsx` and send through `src/webview/src/bridge.ts`

**Checkpoint**: All P1 stories work. This is the first releasable increment.

---

## Phase 7: User Story 4 — Repeated references once, with every location (P2)

**Goal**: One entry per destination, all locations kept, deterministic order.

**Independent Test**: A fixture with repeats gives the expected groups and counts, identically across 10 scans.

- [ ] T050 [P] [US4] Add repeated destinations to `FIX/` (several files, different host case, default port, trailing slash, different credentials, different databases, two unresolved with the same key, two with no name)
- [ ] T051 [P] [US4] Write failing tests in `UT/Source/GroupKeyTests.cs` for spec FR-017 and research R8 (including that unresolved findings with the same key name but different categories stay separate), and a 10-run determinism test in `IT/SourceScanTests.cs`
- [ ] T052 [P] [US4] Write failing tests in `tests/webview-unit/group-source.test.ts` and `source-references.test.tsx` for data-model.md `SourceReferenceGroup.occurrences`, ordering, counts and a single-occurrence group shown expanded
- [ ] T053 [US4] Implement `SRC/Findings/GroupKey.cs` from the normalised masked destination only (data-model.md `SourceFinding.groupKey`) and use it in `SourceFindingFactory.cs`
- [ ] T054 [US4] Create `src/webview/src/results/group-source.ts`, implementing data-model.md `SourceReferenceGroup.category`, `SourceReferenceGroup.status`, `SourceReferenceGroup.literalType`, `SourceReferenceGroup.label`, `SourceReferenceGroup.maskedValue` and `SourceReferenceGroup.occurrences`, and show groups as native disclosures in `SourceReferences.tsx`; update counts in `scan-state.ts`

---

## Phase 8: User Story 6 — Results even when code is incomplete (P3)

**Goal**: Broken, huge or hostile files produce diagnostics; everything else is still reported.

**Independent Test**: A fixture with a syntax error, an oversized file and valid files gives the valid findings, diagnostics and a partial state; cancel stops a large scan.

- [ ] T055 [P] [US6] Write failing tests in `UT/Source/ResilienceTests.cs`: syntax error → `source_syntax_errors` (data-model.md Diagnostics) with position and no compiler text, other findings kept; over 5 MB → `file_too_large`; depth over 400 (a very long concatenation) → `file_too_deep` without crashing; unreadable file; shared result limit
- [ ] T056 [US6] Implement per-file diagnostics, the iterative depth check (research R10) and file outcome counts in `SRC/SourceScanner.cs`; add the new code to `CONF/ScanDiagnostics.cs`
- [ ] T057 [US6] Add to `IT/PerformanceTests.cs`: 2,000 generated C# files under 60 s, and a killed source scan exits within 2 s; if too slow, apply the pre-filter in research R12

---

## Phase 9: Polish and cross-cutting

- [ ] T058 [P] Write `docs/source-discovery.md`: catalogue, status meanings, exclusions and every limitation in rules §7 (spec FR-025); link it from `README.md` and `src/extension/README.md`
- [ ] T059 [P] Write `docs/adr/0003-source-discovery.md` from the "Changes to earlier decisions" table in plan.md; update `docs/governance/architecture.md`
- [ ] T060 Update `tests/extension-e2e/walking-skeleton.test.ts` if it depends on the old scan method or progress title; run `npm run check`, `npm test`, `npm run package` and `npm run package:verify`, and record the VSIX size change
- [ ] T061 Run the quickstart.md manual walk-through (keyboard; light, dark and high-contrast themes) and record results in `specs/003-source-code-discovery/evidence/validation.md`

---

## Dependencies

```text
Setup (T001–T003)
  └─ Foundational (T004–T012)
       └─ US1 (T013–T035)
            ├─ US5 (T036–T039)   required before any merge of US1
            ├─ US3 (T040–T043)
            ├─ US2 (T044–T049)
            ├─ US4 (T050–T054)   UI task T054 after T049
            └─ US6 (T055–T057)
                 Polish (T058–T061) after all stories
```

US3, US5 and US6 touch `SRC/SourceScanner.cs` or the factory, so finish one before starting the next. US2 and US4 both edit `SourceReferences.tsx`.

## Parallel examples

| Story | Can be done together |
|---|---|
| Foundational | T004, T007, T010 |
| US1 | T013–T022 (separate test files); then T032 and T033 |
| US5 | T036, T037 |
| US3 | T040, T041 |
| US2 | T044, T045, T046 |
| US4 | T050, T051, T052 |
| Polish | T058, T059 |

## Implementation strategy

1. **MVP**: Setup, Foundational, US1 and US5. Source references appear in the panel, safely masked.
2. Add US3 so the results can be trusted on real repositories.
3. Add US2 for navigation. All P1 stories are then done.
4. Add US4, then US6, then polish.

Commit after each task or small group, with `npm run check` passing at every checkpoint.
