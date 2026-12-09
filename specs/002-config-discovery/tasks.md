# Tasks: Configuration Discovery (Feature 1)

**Input**: Design documents in `specs/002-config-discovery/`: [plan.md](plan.md), [spec.md](spec.md), [research.md](research.md), [data-model.md](data-model.md), [contracts/](contracts/), [quickstart.md](quickstart.md)

**Tests**: Required. Constitution Principle V mandates TDD and FR-023 requires unit and integration tests. In every phase, write the tests first and see them fail before implementing.

**Paths** (used below in full):

- Library: `src/analyzer/src/OutboundLens.Analyzer.Configuration/`
- Analyzer unit tests: `tests/analyzer-unit/OutboundLens.Analyzer.UnitTests/`
- Analyzer integration tests: `tests/analyzer-integration/OutboundLens.Analyzer.IntegrationTests/`
- "Rules" means `specs/002-config-discovery/contracts/configuration-discovery-rules.md`

**Safety rule**: no task may let a raw configuration value leave the analyzer. Until User Story 2 is done, every `maskedValue` is `***` and any URL or token-like part of a key path is `***`.

## Format: `[ID] [P?] [Story] Description`

- **[P]**: Can run in parallel (different files, no dependency on an unfinished task)
- **[Story]**: US1–US5 from spec.md

---

## Phase 1: Setup

- [X] T001 Create and switch to branch `002-config-discovery`; commit the existing `specs/002-config-discovery/` documents and `.specify/feature.json` (if tracked)
- [X] T002 Create `src/analyzer/src/OutboundLens.Analyzer.Configuration/OutboundLens.Analyzer.Configuration.csproj` (net10.0, references `OutboundLens.Analyzer.Core`, no packages, `InternalsVisibleTo` the unit tests); add it to `src/analyzer/OutboundLens.Analyzer.slnx`
- [X] T003 Reference the new library from `src/analyzer/src/OutboundLens.Analyzer/OutboundLens.Analyzer.csproj` and `tests/analyzer-unit/OutboundLens.Analyzer.UnitTests/OutboundLens.Analyzer.UnitTests.csproj`; regenerate each affected `packages.lock.json` with `dotnet restore src/analyzer/OutboundLens.Analyzer.slnx --force-evaluate` and confirm `npm run setup:dotnet` passes in locked mode

---

## Phase 2: Foundational (blocks all user stories)

**Purpose**: Protocol 1.1, contracts, and a scan that runs end to end in the analyzer and returns nothing.

### Contracts

- [X] T004 [P] Add valid and invalid examples to `src/contracts/examples/valid/` and `src/contracts/examples/invalid/` for: `configuration-finding`, `scan-summary`, `analyzer-notification` (progress and batch), the `scanConfiguration` request, the scan response, and the four messages in `contracts/webview-scan-messages.md`; include a diagnostic with `workspaceFolder`
- [X] T005 [P] Create `src/contracts/schemas/configuration-finding.schema.json` implementing data-model.md `ConfigurationFinding.id`, `ConfigurationFinding.status`, `ConfigurationFinding.kind`, `ConfigurationFinding.label`, `ConfigurationFinding.maskedValue`, `ConfigurationFinding.location`, `ConfigurationFinding.workspaceFolder`, `ConfigurationFinding.configKeyPath`, `ConfigurationFinding.environmentVariant`, `ConfigurationFinding.isLocal`, `ConfigurationFinding.isGitIgnored` and `ConfigurationFinding.references`
- [X] T006 [P] Create `src/contracts/schemas/scan-summary.schema.json` implementing data-model.md `ScanSummary.state`, `ScanSummary.configFilesFound`, `ScanSummary.filesAnalysed`, `ScanSummary.filesSkipped`, `ScanSummary.filesFailed`, `ScanSummary.findingCount`, `ScanSummary.diagnosticCount` and `ScanSummary.durationMs`
- [X] T007 Create `src/contracts/schemas/analyzer-notification.schema.json` per `contracts/analyzer-scan-protocol.md`, implementing data-model.md `ScanProgress.directoriesVisited`, `ScanProgress.filesAnalysed` and `ScanProgress.findingsSoFar`, with batches of at most 100 findings and 100 diagnostics; add the optional data-model.md `Diagnostic.workspaceFolder` to `src/contracts/schemas/diagnostic.schema.json`
- [X] T008 Extend `src/contracts/schemas/analyzer-request.schema.json` (method `scanConfiguration` with `workspaceFolders` params; `health` params stay empty) and `src/contracts/schemas/analyzer-response.schema.json` (result is a health result or a scan summary)
- [X] T009 Extend `src/contracts/schemas/webview-message.schema.json` with `webview/requestScan`, `webview/cancelScan`, `host/scanStatus` and `host/scanResults` per `contracts/webview-scan-messages.md`
- [X] T010 Set the protocol version to 1.1 and export the new types and validators in `src/contracts/src/index.ts`; run `npm run contracts:generate`; make `tests/extension-unit/contracts.test.ts` pass against the new examples

### Analyzer protocol

- [X] T011 Write failing tests in `tests/analyzer-unit/OutboundLens.Analyzer.UnitTests/ScanProtocolTests.cs`: request parsing and rejection (0 or over 50 folders, relative path, extra property), notification then response ordering, batches split to stay under 1 MiB, and the new examples in `ContractExamplesTests.cs`
- [X] T012 Add records `ScanRequestParams`, `ConfigurationFinding`, `ScanProgress`, `ScanSummary` and `AnalyzerNotification` under `src/analyzer/src/OutboundLens.Analyzer.Core/Protocol/`, register them in `ProtocolJsonContext.cs`, and set `ProtocolVersions.Current` to `1.1`
- [X] T013 Update `src/analyzer/src/OutboundLens.Analyzer.Core/RequestDispatcher.cs` to dispatch `scanConfiguration` through an injected scanner interface that emits notifications, keeping `health` behaviour unchanged and Core free of file access; update `src/analyzer/src/OutboundLens.Analyzer/Program.cs` to write and flush each line
- [X] T014 Add `src/analyzer/src/OutboundLens.Analyzer.Configuration/ConfigurationScanner.cs` implementing that interface and returning an empty `complete` summary; wire it up in `Program.cs`
- [X] T015 Update `tests/scripts-unit/scope-guard.test.ts`: allow methods `health` and `scanConfiguration` (match however the dispatcher now declares them); keep the Roslyn ban and the host/Webview file-access ban; add a check that no analyzer source calls `GetEnvironmentVariable`, `GetEnvironmentVariables` or `ExpandEnvironmentVariables`; and that no analyzer source uses `HttpClient`, `WebRequest`, `Socket`, `TcpClient`, `UdpClient` or `Dns` (FR-013)

### Fail-closed finding construction

- [X] T016 Write a test in `tests/analyzer-unit/OutboundLens.Analyzer.UnitTests/Configuration/FindingFactoryTests.cs` showing a finding built from a raw value has `maskedValue` `***`, a label with no part of the value, and a stable `ConfigurationFinding.id` (data-model.md) not derived from the value; a token-like or URL key segment is `***` in `ConfigurationFinding.configKeyPath` and the label
- [X] T017 Implement `src/analyzer/src/OutboundLens.Analyzer.Configuration/Masking/FindingFactory.cs` as the only way to create a `ConfigurationFinding`, masking the whole value, replacing URL or token-like key segments (Rules §6) with `***`, and labelling with the masked key name

**Checkpoint**: `npm run check`, `test:analyzer-unit` and `test:extension-unit` pass; a `scanConfiguration` request returns an empty summary.

---

## Phase 3: User Story 1 - Find dependencies in JSON settings (P1) 🎯

**Goal**: Run a scan from the editor and see every external value in `appsettings*.json`, with file, key path and line.

**Independent Test**: Scan the fixture; every entry in `expected-findings.json` appears and no ordinary local value does.

### Fixtures and tests

- [X] T018 [US1] Create `tests/fixtures/config-discovery/` with nested `appsettings.json` and `appsettings.Production.json` files covering every kind in Rules §4, local addresses, inbound and metadata keys, ordinary local values, a `TermsOfServiceLink` URL, JSON comments, trailing commas, duplicate keys, a test project (`IsTestProject`, no package references) and a `bin/` copy (add with `git add -f`); write `tests/fixtures/config-discovery/expected-findings.json`; add the fixture to `EXPECTED_FIXTURES` in `tests/scripts-unit/fixtures-policy.test.ts`. Use only synthetic `.invalid` hosts. Include a cache-form connection string and one using `Network Address`
- [X] T019 [P] [US1] Write failing tests in `tests/analyzer-unit/OutboundLens.Analyzer.UnitTests/Configuration/WorkspaceWalkerTests.cs` for Rules §1 (JSON names, variant) and §2 (excluded directories, test projects per research R5, generated files, links per research R9, ordinal order)
- [X] T020 [P] [US1] Write failing tests in `tests/analyzer-unit/OutboundLens.Analyzer.UnitTests/Configuration/JsonParserTests.cs`: nested and array key paths, line and column, comments, trailing commas, UTF-8 and UTF-16 byte-order marks, duplicate keys, empty file
- [X] T021 [P] [US1] Write failing tests in `tests/analyzer-unit/OutboundLens.Analyzer.UnitTests/Configuration/RecognitionTests.cs` with a positive and negative case for every row of Rules §3 and §4, the never-reported list, local-address detection and the confirmed/inferred status (FR-008a); include the cache-form connection string and the `Addr`, `Address` and `Network Address` names

### Analyzer implementation

- [X] T022 [P] [US1] Implement the walk and exclusions in `src/analyzer/src/OutboundLens.Analyzer.Configuration/Files/WorkspaceWalker.cs` and `Files/TestProjectDetector.cs`
- [X] T023 [P] [US1] Implement `src/analyzer/src/OutboundLens.Analyzer.Configuration/Parsing/JsonConfigurationParser.cs` with `Utf8JsonReader` (research R3), yielding key path, value, line and column
- [X] T024 [P] [US1] Implement key rules (Rules §3) in `src/analyzer/src/OutboundLens.Analyzer.Configuration/Recognition/KeyRules.cs`
- [X] T025 [US1] Implement value recognition (Rules §4, local detection, one finding per endpoint in lists) in `src/analyzer/src/OutboundLens.Analyzer.Configuration/Recognition/ValueRecognizer.cs`, setting data-model.md `ConfigurationFinding.kind`, `ConfigurationFinding.status` and `ConfigurationFinding.isLocal`
- [X] T026 [US1] Connect walker, parser, recogniser and `FindingFactory` in `ConfigurationScanner.cs`: stream findings in the required order with batches, fill data-model.md `ConfigurationFinding.workspaceFolder`, `ConfigurationFinding.location` and `ConfigurationFinding.environmentVariant`, and return summary counts
- [X] T027 [US1] Write `tests/analyzer-integration/OutboundLens.Analyzer.IntegrationTests/ConfigurationScanTests.cs`: run the real process on the fixture, validate every line against the schemas, compare with `expected-findings.json` (SC-001, SC-002), and assert two runs give identical findings (FR-015)

### Extension host

- [X] T028 [P] [US1] Write failing tests in `tests/extension-unit/analyzer-scan.test.ts` (using `fakes/fake-child.ts`) for every row of the "Host behaviour" table in `contracts/analyzer-scan-protocol.md` except cancel and timeouts
- [X] T029 [P] [US1] Write failing tests in `tests/extension-unit/scan-controller.test.ts` for the data-model.md `ScanState` transitions, single running scan, no-workspace state, and resending held results; extend `tests/extension-unit/message-router.test.ts` for the two new Webview-to-host types
- [X] T030 [US1] Add `scan()` to `src/extension/src/analyzer/analyzer-client.ts`: send folder paths, validate each notification and the response, check summary counts, never log line contents or paths
- [X] T031 [US1] Create `src/extension/src/scan/scan-controller.ts` holding the scan state and results in memory only
- [X] T032 [US1] Route the new messages in `src/extension/src/panel/message-router.ts` and `panel/host-session.ts`, resending status and results on `webview/ready`
- [X] T033 [US1] Register `outboundLens.scan` ("OutboundLens: Scan Workspace") in `src/extension/package.json` and `src/extension/src/extension.ts`; it opens the panel and starts a scan of all workspace folders; expose what the editor tests need in `src/extension/src/test-api.ts`

### Results view

- [X] T034 [US1] Write failing tests in `tests/webview-unit/results-list.test.tsx` per "Results view" in `contracts/webview-scan-messages.md`: sections with counts, all finding fields, "Local" and status as text, folder name only with several folders, repository text rendered as text, keyboard operation, polite announcements
- [X] T035 [US1] Create `src/webview/src/results/ResultsList.tsx`, update `src/webview/src/App.tsx` (Scan button, scan states; replace the walking-skeleton subtitle) and `src/webview/src/styles.css` (VS Code theme variables only); keep existing `App.test.tsx` behaviour passing
- [X] T036 [US1] Write `tests/extension-integration/scan.test.ts`: open the fixture, run the command, assert the expected findings reach the panel; add the fixture as the launch folder for that suite in `.vscode-test.mjs` without breaking the existing suites

**Checkpoint**: Scanning the fixture from the editor lists every expected dependency, all values shown as `***`.

---

## Phase 4: User Story 2 - Never expose secrets (P1)

**Goal**: Show the useful parts of each value while masking everything sensitive. Required before any release.

**Independent Test**: Canaries planted everywhere in SC-003 appear in no result, panel, log or diagnostic, while servers and databases stay readable.

- [X] T037 [P] [US2] Write failing tests in `tests/analyzer-unit/OutboundLens.Analyzer.UnitTests/Configuration/ConnectionStringMaskingTests.cs`: the allow-list in Rules §6, user names masked, unknown field names masked, quoted semicolons, nested URL fields, and each "not confidently parsed" case; the cache form (every option value masked)
- [X] T038 [P] [US2] Write failing tests in `tests/analyzer-unit/OutboundLens.Analyzer.UnitTests/Configuration/AddressMaskingTests.cs`: user information, query, fragment, token-like segments (both thresholds, percent-encoded), all three webhook cases including `discord.com/api/webhooks/…`, long host-name parts, `user:password@host`, multi-host lists, network shares, values over 8,192 characters; which unparseable values are reported, and as `inferred` (a long blob under an ordinary key is not)
- [X] T039 [P] [US2] Write failing tests in `tests/analyzer-unit/OutboundLens.Analyzer.UnitTests/Configuration/KeyPathAndLabelTests.cs`: secrets used as key names, data-model.md `ConfigurationFinding.configKeyPath` truncation, and `ConfigurationFinding.label` built only from the permitted parts; truncation of `ConfigurationFinding.maskedValue` and `ConfigurationFinding.label` after masking, so an 8,000-character connection string still passes the schema
- [X] T040 [US2] Implement connection-string masking in `src/analyzer/src/OutboundLens.Analyzer.Configuration/Masking/ConnectionStringMasker.cs`
- [X] T041 [US2] Implement URL, service URI, host, broker and share masking in `src/analyzer/src/OutboundLens.Analyzer.Configuration/Masking/AddressMasker.cs`
- [X] T042 [US2] Implement key-path masking and label building in `Masking/KeyPathMasker.cs` and `Masking/LabelBuilder.cs` under `src/analyzer/src/OutboundLens.Analyzer.Configuration/`
- [X] T043 [US2] Update `Masking/FindingFactory.cs` to use the maskers, falling back to kind `unknown` and `***` on any failure or exception; set data-model.md `ConfigurationFinding.maskedValue`; update `tests/fixtures/config-discovery/expected-findings.json` with the masked values; apply the truncation limits in Rules §7 after masking
- [X] T044 [US2] Add canaries to every location listed in SC-003 under `tests/fixtures/config-discovery/`, and write `tests/analyzer-integration/OutboundLens.Analyzer.IntegrationTests/SecretLeakTests.cs` asserting none appears on stdout or stderr
- [X] T045 [US2] Enforce FR-016a: review log calls in `src/analyzer/src/OutboundLens.Analyzer/Program.cs`, the new library, `src/extension/src/analyzer/analyzer-client.ts` and `src/extension/src/scan/scan-controller.ts`; add assertions to `tests/extension-unit/analyzer-scan.test.ts` and `tests/extension-integration/scan.test.ts` that logs contain no canary, workspace path, file path or key path
- [X] T046 [US2] Add a test in `tests/webview-unit/results-list.test.tsx` that results are never passed to the Webview `setState` API, and in `tests/extension-unit/scan-controller.test.ts` that nothing is written to editor storage (FR-016)

**Checkpoint**: US1 and US2 together are the minimum releasable increment.

---

## Phase 5: User Story 3 - .NET XML configuration (P2)

**Goal**: Findings from `web.config`, `app.config`, transforms and other recognised XML.

**Independent Test**: Only recognised XML files produce findings; namespaces and assembly metadata produce none.

- [ ] T047 [US3] Add to `tests/fixtures/config-discovery/`: `web.config`, `app.config`, `web.Release.config` (including a removal transform), a recognised custom XML file, unrelated XML (including a malformed one), an `<auto-generated>` file, and namespace/`runtime`/`configSections` URLs; extend `expected-findings.json`
- [ ] T048 [P] [US3] Write failing tests in `tests/analyzer-unit/OutboundLens.Analyzer.UnitTests/Configuration/XmlParserTests.cs`: key paths (`connectionStrings/Name`, `appSettings/Key`, service client endpoints), positions, recognition gate (Rules §1), metadata exclusions, transform removals, DTD and external-entity rejection, depth over 64
- [ ] T049 [US3] Implement `src/analyzer/src/OutboundLens.Analyzer.Configuration/Parsing/XmlConfigurationParser.cs` with the hardened `XmlReader` settings in research R4
- [ ] T050 [US3] Add XML file selection to `Files/WorkspaceWalker.cs` and call the XML parser from `ConfigurationScanner.cs`; extend `ConfigurationScanTests.cs` and add canaries in XML to `SecretLeakTests.cs`

**Checkpoint**: Mixed .NET repositories are fully covered.

---

## Phase 6: User Story 4 - Unresolved references (P2)

**Goal**: Placeholders, environment variables and secret references appear as unresolved, never guessed.

**Independent Test**: Every form in Rules §5 is listed as unresolved, even with matching environment variables set to canaries.

- [ ] T051 [US4] Add every reference form in Rules §5 to `tests/fixtures/config-discovery/`, including mixed literal/reference values, defaults containing canaries and `<canary>`; extend `expected-findings.json`
- [ ] T052 [P] [US4] Write failing tests in `tests/analyzer-unit/OutboundLens.Analyzer.UnitTests/Configuration/ReferenceTests.cs`: each form and type, literal versus referenced destination (FR-012), discarded defaults, every name-omission condition (FR-012a), reporting only when the key or surrounding value indicates an endpoint
- [ ] T053 [US4] Implement `src/analyzer/src/OutboundLens.Analyzer.Configuration/Recognition/ReferenceDetector.cs`
- [ ] T054 [US4] Use it in `Recognition/ValueRecognizer.cs` and `Masking/FindingFactory.cs` to set status `unresolved` and data-model.md `ConfigurationFinding.references`
- [ ] T055 [US4] Show unresolved entries with reference type and optional name in `src/webview/src/results/ResultsList.tsx`, with a test in `tests/webview-unit/results-list.test.tsx`
- [ ] T056 [US4] In `tests/analyzer-integration/OutboundLens.Analyzer.IntegrationTests/SecretLeakTests.cs`, start the analyzer with environment variables named like the fixture references and set to canaries; assert no value appears (SC-003, SC-004)

**Checkpoint**: Nothing that depends on deployment-time values disappears silently.

---

## Phase 7: User Story 5 - Resilience, progress and cancel (P3)

**Goal**: Broken files are reported without stopping the scan; the user sees progress and can cancel.

**Independent Test**: A fixture with malformed, oversized and valid files gives all valid results, one diagnostic per bad file and a "partial" state; cancelling stops within 2 s.

- [ ] T057 [P] [US5] Write failing tests in `tests/analyzer-unit/OutboundLens.Analyzer.UnitTests/Configuration/DiagnosticTests.cs` for every code in data-model.md "Diagnostic" and every limit in Rules §7, `partial` state (`ScanSummary.state`), messages without file content, and progress at least every 500 ms
- [ ] T058 [P] [US5] Write failing tests in `tests/extension-unit/analyzer-scan.test.ts` and `scan-controller.test.ts` for cancel (process tree killed, findings kept, no error shown), the 30 s no-output timeout and the 10 min cap (research R2); and that a cancellable progress notification is shown while running and closed when the scan ends (put the notification behind an injected interface)
- [ ] T059 [US5] Implement per-file error handling, diagnostics, limits and progress in `ConfigurationScanner.cs` and `Files/WorkspaceWalker.cs`; set data-model.md `Diagnostic.code`, `Diagnostic.severity` and `Diagnostic.workspaceFolder`
- [ ] T060 [US5] Implement cancel and the two timeouts in `src/extension/src/analyzer/analyzer-client.ts` and `scan/scan-controller.ts`
- [ ] T061 [US5] Show a cancellable progress notification from `src/extension/src/scan/scan-controller.ts` (wired in `extension.ts`); handle `webview/cancelScan`
- [ ] T062 [US5] Add to `src/webview/src/results/ResultsList.tsx` the **Problems** section, Cancel button and the partial, cancelled, failed, no-configuration-files and no-folder states, with tests in `tests/webview-unit/results-list.test.tsx`; show the folder name on a problem when there are several folders
- [ ] T063 [US5] Write `tests/analyzer-integration/OutboundLens.Analyzer.IntegrationTests/ResilienceTests.cs`: generate bad files in a temporary directory (malformed, over 5 MB, too deep, DTD, unreadable where the OS allows) beside valid ones and assert SC-005
- [ ] T064 [US5] Write `tests/analyzer-integration/OutboundLens.Analyzer.IntegrationTests/PerformanceTests.cs`: 10,000 generated files with 200 configuration files complete in under 30 s (SC-006); killing a running scan ends the process within 2 s (SC-007)

**Checkpoint**: All five stories work.

---

## Phase 8: Polish and cross-cutting

### Git-ignored files (FR-005a, FR-013a)

- [ ] T065 Write failing tests in `tests/analyzer-integration/OutboundLens.Analyzer.IntegrationTests/GitIgnoreTests.cs` using temporary repositories: ignored file marked, tracked file not marked, no repository or no Git gives no mark, and a repository that sets `core.fsmonitor` and `core.hooksPath` to a marker script never runs it
- [ ] T066 Implement `src/analyzer/src/OutboundLens.Analyzer.Configuration/Files/GitIgnoreProbe.cs` exactly as research R6; set data-model.md `ConfigurationFinding.isGitIgnored` in `ConfigurationScanner.cs`; show the "Git-ignored" text tag in `src/webview/src/results/ResultsList.tsx` with a webview test

### Documentation

- [ ] T067 [P] Write `docs/configuration-discovery.md`: supported files, recognition rules, exclusions, limits, masking, and known limitations including what masking can miss (FR-022) and the imported-`.props` limitation (research R5)
- [ ] T068 [P] Write `docs/adr/0002-configuration-scan-protocol.md` recording the "Changes to Feature 0 decisions" table in plan.md
- [ ] T069 [P] Update `docs/governance/architecture.md` (protocol 1.1, streaming, new library, Git use) and `README.md`, `src/extension/README.md` and `docs/development.md` for the scan command; tell the user that the Notion architecture page needs the same change
- [ ] T070 [P] Update `specs/002-config-discovery/quickstart.md` so the Git-ignored check says to create `appsettings.Local.json` and ignore it before scanning

### Final verification

- [ ] T071 Extend `tests/extension-e2e/walking-skeleton.test.ts` (or add `tests/extension-e2e/scan.test.ts`) with one end-to-end scan, keeping the activation-time and health assertions
- [ ] T072 Run `npm run package` and `npm run package:verify`; make sure the VSIX contains the new analyzer library and no fixtures, updating `scripts/package-verify.ts` and its test only if its file list requires it
- [ ] T073 Run `npm run check` and `npm test`, then the manual walk-through in `quickstart.md`; record the results in `specs/002-config-discovery/evidence/validation.md`, and set the spec status in `spec.md` once delivered

---

## Dependencies & Execution Order

```text
Setup ─▶ Foundational ─▶ US1 ─▶ US2 ─┬─▶ US3 ─┐
                                      ├─▶ US4 ─┼─▶ Polish
                                      └─▶ US5 ─┘
```

- **US1** needs only the foundation.
- **US2** builds on US1's recognisers.
- **US3, US4, US5** each need US1 and US2 and are independent of each other. US3 and US4 both touch `expected-findings.json`, and all three touch `ConfigurationScanner.cs` or `ResultsList.tsx`, so coordinate if run in parallel.
- Within a phase: fixtures, then failing tests, then implementation, then integration tests.
- T005 and T006 come before T007–T009; T010 comes after all of them.

## Parallel Examples

| Phase | Can run together |
|---|---|
| Foundational | T004, T005, T006 |
| US1 | Tests T019, T020, T021; then T022, T023, T024; separately T028, T029 |
| US2 | Tests T037, T038, T039 |
| US3 / US4 | T048 and T052 |
| US5 | Tests T057, T058 |
| Polish | T067, T068, T069, T070 |

## Implementation Strategy

1. **First demo**: Setup, Foundational, US1. Dependencies are listed with every value hidden.
2. **Minimum releasable**: add US2. Values are readable and secrets are masked.
3. **Then**: US3, US4, US5 in priority order, one pull request each.
4. **Finish**: Git-ignored marking, documentation and final verification.

Commit after each task or small group, keep `main` untouched until a pull request passes the required checks.

## Notes

- Never retry, skip or weaken a test to make it pass (F0 FR-029a).
- No new npm or NuGet dependencies are planned. Adding one needs a row in `docs/dependencies.md`.
- Compiler and lint warnings are errors.
