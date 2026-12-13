---
description: "Task list for Feature 10: Packaging, documentation and initial release"
---

# Tasks: Packaging, Documentation and Initial Release

**Input**: Design documents from `/specs/011-packaging-initial-release/`

**Prerequisites**: [plan.md](plan.md), [spec.md](spec.md), [research.md](research.md), [data-model.md](data-model.md), [contracts/](contracts/), [quickstart.md](quickstart.md), [checklists/release.md](checklists/release.md)

**Tests**: Required. The constitution makes test-driven development mandatory. In every phase, write the tests first and see them fail where the thing they check does not exist yet. Documentation checks are shown to fail on a deliberate mismatch before the pages are right (T039). A test that passes on first run is kept: it pins something already right.

## Format: `[ID] [P?] [Story] Description`

- **[P]**: Can run in parallel with the other [P] tasks around it (different files, nothing unfinished needed)
- **[Story]**: US1 to US6 from spec.md

## Path abbreviations

| Short | Path |
|---|---|
| `SCR/` | `scripts/` |
| `SCT/` | `tests/scripts-unit/` |
| `ST/` | `tests/security/` |
| `ET/` | `tests/extension-unit/` |
| `AU/` | `tests/analyzer-unit/OutboundLens.Analyzer.UnitTests/` |
| `AI/` | `tests/analyzer-integration/OutboundLens.Analyzer.IntegrationTests/` |
| `EXT/` | `src/extension/` |
| `SMP/` | `samples/shop-demo/` |
| `GH/` | `.github/` |
| `MEDIA/` | `docs/media/` |
| `EV/` | `specs/011-packaging-initial-release/evidence/` |

Names such as `ReleaseManifest.revision` refer to the tables in [data-model.md](data-model.md). Command names are those of [contracts/release-commands.md](contracts/release-commands.md).

**Findings.** Anything a check shows to be wrong is written to `EV/findings.md` as it is found (`R-001`, `R-002`, …) with where it came from and what was done, so the release record is assembled and not remembered. The first one is already known: the analyzer files in the package carry the build machine's path, and PDB files ship (research R1, R2). A critical or high finding is fixed in this feature or recorded as an exception with risk, mitigation, owner and review date.

**Never in the repository**: a Marketplace token, a publisher secret or an account detail (spec FR-027). Never publish, tag or create a public release; that is the maintainer's (FR-027, SC-011).

---

## Phase 1: Setup

- [X] T001 Confirm you are on the git branch `011-packaging-initial-release` (created from `main` at the merge of PR #30), keeping the uncommitted `specs/011-packaging-initial-release/`; run `npm ci`, `npm run build` and `npm test` and confirm they pass before any change. If a Vitest project fails with "Cannot read properties of undefined (reading 'config')" or "no tests", clear `node_modules/.vite/vitest` and rerun
- [X] T002 Create `EV/findings.md` (empty table: id, severity, where, what, outcome), `EV/validation.md` (headings: run, not run, why) and `EV/README.md` listing the evidence files this feature writes (open-items.md, clean-install.md, reproducibility.md, network-inspection.md, doc-drift-drill.md, release-readiness.md); then add the first finding `R-001` (machine path and PDB files in the package) from research R1
- [X] T003 [P] Add the `release:manifest`, `release:reproduce`, `release:check`, `release:install`, `release:media` and `release:icon` entries to the root `package.json` scripts, each running its `SCR/` script with `node` (the scripts do not exist yet; this fixes the names the other tasks use), and add the new `SCR/` files to `scripts/tsconfig.json` as they are created

---

## Phase 2: Foundational (blocks all stories)

**Purpose**: the pieces more than one story needs: the sample, zip reading with checksums, and the findings log.

- [X] T004 [P] Write `AI/SampleScanTests.cs` first: scan `SMP/` with the published analyzer and assert `SampleExpectation.applications` (3), `SampleExpectation.dependenciesByCategory` (at least one in each of HTTP/API, database, messaging, cache and storage), `SampleExpectation.usedByTwo` (at least 1: one dependency with two applications, not the product's Shared section), `SampleExpectation.needsReview` (at least 1), `SampleExpectation.failures` (0) from [data-model.md](data-model.md); it fails until T006
- [X] T005 [P] Write `SCT/fixtures-policy.test.ts` additions first: every address in `SMP/` ends in `.invalid` or `.example`, and no value in it matches a secret pattern unless the line carries the marker `fake` (`SampleExpectation.values` in [data-model.md](data-model.md)); it fails until T006
- [X] T006 Create the sample repository `SMP/`: three deployable applications (a web API, a worker service, an Azure Functions app) and one shared library, with `appsettings.json` and C# that give one dependency in each of the five categories, one dependency used by two applications (one node with a line from each), and one project whose type its settings do not show (so it is shown as needing review); invented names only; a `SMP/README.md` with the two-line purpose and how to open it. Make T004 and T005 pass
- [X] T007 [P] Write `SCT/zip-entries.test.ts` first, then `SCR/lib/zip-entries.ts`: list a zip's entries with size, CRC and SHA-256 of the content (inflating through `node:zlib`, no new dependency), read one entry's bytes, and compute the SHA-256 of the whole file; used by T014, T015, T016, T022 and T023. Extend `listZipEntries` in `SCR/package-verify.ts` to reuse it without changing its existing behaviour (its tests in `SCT/package-verify.test.ts` stay green)

**Checkpoint**: the sample scans as expected, and zip entries can be read with checksums.

---

## Phase 3: User Story 1 - A user installs the release and it works (Priority: P1) 🎯 MVP

**Goal**: the built package installs into a clean profile and the core workflows work; a missing runtime is explained.

**Independent Test**: run `npm run release:install` with the built package on the minimum and the current stable editor.

### Tests for User Story 1

- [X] T008 [P] [US1] Write `SCT/clean-install.test.ts` first: argument parsing (`--vsix`, `--version minimum|current|<n>`, `--theme`, `--no-network`), the editor install command it builds (extensions folder and user-data folder in a throwaway directory), the rule that a missing package or editor is exit 2, and the check that no extension host or analyzer process remains after uninstall; use fakes only at the process boundary
- [X] T009 [P] [US1] Write `ET/runtime-message.test.ts` first: when the locator reports `analyzer.runtime_not_found`, the message shown to the user names the .NET 10 runtime, names the setting `outboundLens.dotnetPath`, and links to the requirements section of the listing page; it fails if the message says only that a command was not found (spec FR-010)

### Implementation for User Story 1

- [X] T010 [US1] Extend `launch` in `SCR/editor-pass.ts` with an option that loads an **installed** extension from an extensions folder instead of `--extensionDevelopmentPath`, keeping every existing mode and its tests; the editor-pass modes still pass
- [X] T011 [US1] Write `SCR/clean-install.ts`: install the package with the editor's own command line into an empty extensions folder and user-data folder; launch through T010; run the core path on `SMP/` (open command, scan, select a node, open the inspector, open one evidence line and read that the editor shows the file and line, then a search and a filter); run again with `outboundLens.dotnetPath` set (machine scope) to a path that does not exist and require the message of T009; then the edge cases of the spec: install the same package again over the first install and require the core path still works, open a folder with no .NET files and require the existing "does not look like a supported repository" message, open a workspace with two folders (the sample and a folder with no .NET files) and require the panel to say what it found, and open the sample in restricted mode and require the extension to say it is disabled there; uninstall and require no OutboundLens process and no changed file under `SMP/`; print one line per step and exit 0, 1 or 2 as the contract says
- [X] T012 [US1] Make T009 pass: in `EXT/src/analyzer/diagnostics.ts` and where the panel's runtime-missing notice is built, name the .NET 10 runtime, the setting and the requirements section of the listing page, without changing any other message (spec FR-010, FR-029); keep the existing runtime-locator tests green
- [X] T013 [US1] Run `npm run release:install` for the built package on 1.149.1 and on the current stable editor on this machine (Windows), in the theme "Default Dark Modern"; record the steps, versions and result in `EV/clean-install.md`; any failure becomes a finding and is fixed with a test first

**Checkpoint**: on this machine, the package installs into an empty profile on both editors and the core path and the runtime message work.

---

## Phase 4: User Story 2 - The same source gives the same release (Priority: P1)

**Goal**: a clean, small, byte-identical package, with a manifest, and a release workflow that proves it.

**Independent Test**: build in two checkouts in different folders and run `npm run release:reproduce`.

### Tests for User Story 2

- [X] T014 [P] [US2] Write `SCT/package-verify.test.ts` additions first: the package check fails on a `*.pdb` entry (spec FR-003), on a machine path found in an entry's bytes (a drive-letter path, a `/home/` or `/Users/` path, the build user's name, the checkout folder), on a package over 15 MB (15,728,640 bytes), and when the icon, changelog, licence or third-party notices are missing, and it reads `extension/package.json` inside the package to require the version and `preview: true`; it passes on a clean fixture package built in the test
- [X] T015 [P] [US2] Write `SCT/release-manifest.test.ts` first: the manifest produced from a fixture package follows [contracts/release-manifest.md](contracts/release-manifest.md) and the rules of `ReleaseManifest.schemaVersion`, `ReleaseManifest.version`, `ReleaseManifest.preview`, `ReleaseManifest.revision`, `ReleaseManifest.buildTime`, `ReleaseManifest.package.name`, `ReleaseManifest.package.sha256`, `ReleaseManifest.entries[].path`, `ReleaseManifest.entries[].size`, `ReleaseManifest.entries[].sha256` and `ReleaseManifest.thirdParty[]` in [data-model.md](data-model.md); the same package gives the same bytes twice; an absolute path or `..` in an entry is refused; on a working tree with uncommitted changes the script fails unless `--allow-dirty` is given, and then the manifest says `revision` is local
- [X] T016 [P] [US2] Write `SCT/release-reproduce.test.ts` first: two identical fixture packages pass; one changed byte, one extra entry and one different date each fail and name the first differing entry; a missing input is exit 2
- [X] T017 [P] [US2] Write `SCT/release-version.test.ts` first: the version is read from `EXT/package.json` and compared with the root `package.json`, the first heading of `CHANGELOG.md`, the `Version:` line of `docs/release/release-checklist.md`, the manifest, and the manifest inside the package (spec FR-004, SC-009); a mismatch names both files and both values; a version of 1.0 or later, or `preview` not `true`, fails (spec FR-007); the `Version:` line of `docs/known-issues.md` and the version stated on the listing page are compared too, once those files have them
- [X] T018 [P] [US2] Extend `SCT/third-party.test.ts` first: the list also names the NuGet packages that ship in the analyzer folder, read from `OutboundLens.Analyzer.deps.json`, each with a licence expression from its `.nuspec`; a shipped assembly with no licence fails; `THIRD-PARTY-NOTICES.md` is generated from the list

### Implementation for User Story 2

- [X] T019 [US2] In the root `Directory.Build.props`, turn on `ContinuousIntegrationBuild` for the published analyzer (and anything else it needs so no build-machine path is written into a DLL), and check by rebuilding that `OutboundLens.Analyzer*.dll` no longer contain the checkout path or the user name; record the before and after in `EV/findings.md` (`R-001`) and `EV/reproducibility.md`
- [X] T020 [US2] Update `SCR/package-vsix.ts`: set `SOURCE_DATE_EPOCH` from the commit time when it is not already set, copy `CHANGELOG.md` and `THIRD-PARTY-NOTICES.md` into the extension folder for the duration of packaging as `LICENSE` is, and keep its exit codes; update `EXT/.vscodeignore` to allow `media/icon.png`, `CHANGELOG.md` and `THIRD-PARTY-NOTICES.md` and to exclude `dist/analyzer/*.pdb` (spec FR-003, research R2)
- [X] T021 [US2] Extend `SCR/third-party.ts` as T018 asks, and write `THIRD-PARTY-NOTICES.md` (generated, git-ignored) at packaging time; run it and read the list for any licence that is not compatible with Apache-2.0 (Principle VI)
- [X] T022 [US2] Extend `SCR/package-verify.ts` as T014 asks, with the allowed-entry list named in one constant (spec FR-003 "allowed list"), the machine-path scan as a function in `SCR/lib/path-leak.ts` (with its own tests in `SCT/path-leak.test.ts`), and an exemption list that starts empty; make T014 pass. If the drive-letter pattern matches harmless text inside the large third-party libraries, add each such entry to the exemption list with its reason and record it in `EV/findings.md`; never relax the pattern
- [X] T023 [US2] Write `SCR/release-manifest.ts` (contract: [release-manifest.md](contracts/release-manifest.md); refuses a dirty working tree unless `--allow-dirty`, so `ReleaseManifest.revision` always names the source of the package) and `SCR/release-reproduce.ts` (contract: [release-commands.md](contracts/release-commands.md)); make T015 and T016 pass
- [X] T024 [US2] Write the version half of `SCR/release-check.ts` (the document half is T062): the comparisons of T017, exit codes 0, 1, 2; make T017 pass. Create the root `CHANGELOG.md` (Keep-a-Changelog layout, one entry `## [0.1.0] - <date>` that says this is an early release) and make the version agree everywhere it is written
- [X] T025 [P] [US2] Update `EXT/package.json`: `preview: true`, `keywords`, `icon` (`media/icon.png`), `galleryBanner`, `bugs.url` (the issue tracker), `homepage`, and `categories` of `["Visualization"]`; keep `publisher` and `private` as they are; extend `SCT/manifest-policy.test.ts` first so it requires each of these and the Preview marker
- [X] T026 [P] [US2] Create the icon: `MEDIA/source/icon.svg` (a simple mark: two nodes joined by a line), `SCR/make-icon.ts` (renders it to a 256 × 256 PNG with the headless browser the measuring scripts use) and the committed `EXT/media/icon.png`; add `SCT/make-icon.test.ts` for the size and format check of the committed file
- [X] T027 [US2] Write `GH/workflows/release-candidate.yml` (contract: [release-commands.md](contracts/release-commands.md)): run by hand with the revision as its only input; `contents: read` only; actions pinned by commit; job `build` (check out the revision twice in two folders, set `SOURCE_DATE_EPOCH`, build and package each, run `release:reproduce`, write the manifest, upload package, manifest, third-party list and checksums); job `clean-install` (matrix Windows and Linux × minimum and current, download the package, run `release:install`, add `--no-network` on Linux once T052 exists); job `verdict` (fails if any job failed; never publishes); extend `SCT/workflow-policy.test.ts` first for the new file's rules
- [X] T028 [US2] Run the two-checkout comparison on this machine: copy the working tree (without `node_modules`, `dist` and `artifacts`) to a second folder at a different path, build and package in both with the same explicit `SOURCE_DATE_EPOCH` (the copy is not a commit, so write any manifest with `--allow-dirty`; the release workflow uses clean checkouts), run `npm run release:reproduce -- <A> <B>`, and record the result, the sizes and the checksums in `EV/reproducibility.md`; also make it fail on purpose once (change one source line in one folder) and record that it names the entry. A difference is a finding and is fixed with a test first
- [X] T029 [US2] Run `npm run package`, `npm run package:verify` and `npm run release:manifest`; confirm the package is at most 15 MB, has no PDB and no machine path, and holds the icon, changelog, licence and notices; record the entry list in `EV/reproducibility.md`

**Checkpoint**: the package is clean and small, two builds match byte for byte, the manifest exists, and the workflow is written (it runs after merge, T073).

---

## Phase 5: User Story 3 - The documentation tells the truth about what the product does (Priority: P1)

**Goal**: pages that say what is supported, excluded, reported and limited, bound to the product by checks that fail on drift.

**Independent Test**: change a documented list without the product (or the reverse) and see a check name the page.

### Tests for User Story 3

- [X] T030 [P] [US3] Write `SCT/docs-categories.test.ts` first: the category names in `docs/dependency-classification.md` and `docs/supported.md` equal the values of `src/contracts/schemas/category.schema.json` through the documented display names (HTTP/API for `http-api`, and so on); an extra or a missing category fails and names the page (`DocumentationClaim`, "The list of categories", in [data-model.md](data-model.md))
- [X] T031 [P] [US3] Write `AU/Documentation/DocumentationDriftTests.cs` first (the analyzer test projects already see the internals): the folders `WorkspaceWalker` skips, the file names `ConfigFile` reads, and the types and members of every `PatternCatalogue` entry each appear in `docs/configuration-discovery.md` or `docs/source-discovery.md`, and every folder and type those pages list exists in the code; the same both ways for the test-project markers, the generated-file rules and the project kinds (spec FR-016); read the pages from the repository root; if a list is private, add the smallest internal read accessor in the analyzer project (no behaviour change, so spec FR-029 holds) and name it in `EV/findings.md`; a difference names the page and the entry (`DocumentationClaim` rows for folders, file names and types)
- [X] T032 [P] [US3] Write `SCT/docs-links.test.ts` first: every relative link and image in `README.md`, `EXT/README.md`, `SMP/README.md` and `docs/**/*.md` points at a file that exists, every image has non-empty alternative text (spec FR-019), and an image path under `MEDIA/` exists; it names the file and the link
- [X] T033 [P] [US3] Write `SCT/supported-page.test.ts` first: `docs/supported.md` has a section each for repository types, configuration formats, exclusions, detection patterns, categories and limits (spec FR-012 to FR-015), each links to its detailed page, and the limits section says the analysis is static and that ambiguous, shared and unresolved results are shown as such (Principle II); `docs/privacy.md` and `docs/reporting-problems.md` exist and carry the headings of T036 and T037

### Implementation for User Story 3

- [X] T034 [US3] Read `docs/configuration-discovery.md`, `source-discovery.md`, `application-attribution.md` and `dependency-classification.md` against the code and the fixtures, and run T030 to T032 to see what fails; write each mismatch to `EV/findings.md` (`R-` ids) and correct the page (or, if the page is right and the code is wrong, record an exception, since this feature changes no behaviour, spec FR-029)
- [X] T035 [US3] Write `docs/supported.md` (spec FR-012 to FR-015): what a supported repository is (.NET / C# projects and their configuration files, with the project kinds listed), the supported configuration formats, the exclusions and how a user can tell something is missing for that reason, the detection patterns and categories (short, linking to the detailed pages), the known limits of the analysis, and the sizes in the performance records of Features 5 to 9, each figure with a link to its record, the kinds of project told apart, and what is not supported; make T033 pass for it
- [X] T036 [US3] Write `docs/privacy.md` (spec FR-017): what runs locally, what is stored and where (nothing is saved but the panel's view choices), what is logged and what is not, that no repository content or secret is transmitted, that no usage data is collected, and the rule that the product makes no network request; each statement links to the page or test that makes it true
- [X] T037 [US3] Write `docs/reporting-problems.md` (spec FR-018): how to open the OutboundLens output channel, what it contains and does not contain, what to remove before sharing it (a secret meaning what masking treats as one, with a link to what masking can miss), where to report (the issue tracker with its forms; security problems privately through `SECURITY.md`), and the facts to include (product version, editor version, theme, steps)
- [X] T038 [US3] Replace the stale status line in `README.md` ("Status: Feature 5…") with the true state (an early release, 0.1.0, with what it does), link the new pages that exist by now (`supported`, `privacy`, `reporting-problems`) from its documentation list, and make T032 pass for it; the links to `known-issues`, `next-release` and `release/` are added in T062, when those files exist
- [X] T039 [US3] Show the checks fail on drift and record it in `EV/doc-drift-drill.md`: for each of T030, T031 and T032, make one deliberate mismatch (a category name added to a page, a skipped folder removed from a page, a link broken), run the check, see it fail and name the page, then undo the change; the file lists the four mismatches and the failing output line for each

**Checkpoint**: every documented list is bound to the product, the new pages exist, and drift is shown to fail.

---

## Phase 6: User Story 4 - A user can see what the product does before installing it (Priority: P2)

**Goal**: pictures from the sample that match the product, a listing page, and quick-start steps that work.

**Independent Test**: run `npm run release:media`, then follow the quick start on a clean install.

### Tests for User Story 4

- [X] T040 [P] [US4] Write `SCT/media.test.ts` first: `MEDIA/media.json` records the sample hash and the panel build hash the pictures came from; the check fails when the panel's built script or style hash differs from the record, until the pictures are remade or the record carries an `unaffectedSince` entry with a reason and a name (spec FR-022); each picture listed exists, is a PNG, and is at most 400 KB; the total is at most 2 MB
- [X] T041 [P] [US4] Write `SCT/listing-readme.test.ts` first: `EXT/README.md` has the early-release status, at least three pictures from `MEDIA/` each with alternative text of at least 20 characters, a quick start that names the sample folder and the two commands (**OutboundLens: Open** and **OutboundLens: Scan Workspace**), the requirements (VS Code 1.149, .NET 10), a statement of where it cannot run (restricted mode, virtual workspaces and the web editor, as declared in the package), a privacy statement that links `docs/privacy.md`, a limits statement that links `docs/supported.md`, and the issue tracker as the place for feedback; and, with every image removed, the quick start and every statement above are still fully readable (the page does not depend on its pictures)

### Implementation for User Story 4

- [X] T042 [US4] Write `SCR/capture-media.ts` (contract: [release-commands.md](contracts/release-commands.md)): with the Feature 9 harness, open `SMP/` in a real editor, scan, and capture the workbench with `Page.captureScreenshot` for these pictures: `MEDIA/graph-dark.png` (graph, Default Dark Modern), `MEDIA/graph-light.png` (graph, Default Light Modern), `MEDIA/inspector-dark.png` (a dependency selected and the inspector open) and `MEDIA/list-dark.png` (the list view); write `MEDIA/media.json` with the hashes of T040; use a fixed window size
- [X] T043 [US4] Run `npm run release:media`; open each picture and read it for anything that is not in the sample (a real name, path, address or secret, the user's name in a title bar or path, other open files); record the review in `EV/validation.md`; remake any that fail
- [X] T044 [US4] Rewrite `EXT/README.md` as the listing page (spec FR-021): what it does in two sentences, three pictures with alternative text that says what the picture shows, the quick start on the sample (open the folder, run the two commands, select a node, open the inspector, open the evidence line), requirements, where it cannot run, privacy and limits statements with links, the status and version, how to give feedback; make T041 pass
- [X] T045 [US4] Extend `SCR/release-check.ts` with the picture-record check of T040 and the listing check of T041 (the document half is T062); make T040 and T041 pass
- [ ] T046 [US4] Quick-start timing (spec SC-005) **needs a person who has not seen the product**: write `EV/validation.md` section "Newcomer quick start" with the steps, the stopwatch fields (who, date, minutes, where they stopped), who qualifies (has not used the product or read its docs or code, not the maintainer) and that over 10 minutes means a fix or a known issue; leave it open; do not fill it in

**Checkpoint**: the pictures match the sample and the product, the listing page is complete, and the newcomer run is waiting for a person.

---

## Phase 7: User Story 5 - A user knows where their data goes and how to report a problem (Priority: P2)

**Goal**: an inspection that nothing leaves the machine and that the diagnostic output holds no secret.

**Independent Test**: run `npm run release:install` and read its network and diagnostics steps.

### Tests for User Story 5

- [X] T047 [P] [US5] Write `SCT/connections.test.ts` first: a parser for the output of `Get-NetTCPConnection` (Windows) and `ss -tnp` (Linux) that lists connections by owning process; a classifier that accepts only loopback and local-pipe connections; a process-tree filter for the editor and its children; and the rule that when the connection list cannot be read, the check **fails** and says so (never passes silently)
- [X] T048 [P] [US5] Write `AU/Documentation/NetworkReferencesTests.cs` first: the published analyzer's own assemblies (`OutboundLens.Analyzer*`) do not reference `System.Net.Http`, `System.Net.Sockets`, `System.Net.WebClient` or `System.Net.Requests`; it names the assembly and the reference when one appears
- [X] T049 [P] [US5] Write `SCT/diagnostic-output.test.ts` first: a helper reads every file under a profile's `logs` folder and finds a canary string; it finds one in a fixture log, ignores none, and an unreadable log folder fails

### Implementation for User Story 5

- [X] T050 [US5] Write `SCR/lib/connections.ts` as T047 asks and call it from `SCR/clean-install.ts` while the scan and every view and action are used; fail on any connection that is not local; also keep the panel's request log (the Feature 9 harness method: any request outside the editor's own resource host fails); record in the result what the sampling cannot see (a connection shorter than the sample interval)
- [X] T051 [US5] In `SCR/clean-install.ts`, scan the fixture that carries the canary secret (`tests/fixtures/` hostile fixture and `tests/editor-support/canary.ts`) in the clean profile, then read the profile's `logs` folder with T049's helper and fail if the canary appears anywhere (spec SC-006)
- [ ] T052 [US5] Add the no-network option to `SCR/clean-install.ts` (`--no-network`, Linux only): run the editor inside an empty network namespace (`unshare -rn`); the scan must still complete; on Windows the option is refused with exit 2 and a message; add its step to the workflow of T027
- [X] T053 [US5] Extend `ST/no-egress.test.ts` first, then fix if it fails: the package's `extension/dist/extension.js` does not import `http`, `https`, `net`, `tls`, `dgram` or `dns` and holds no `fetch(` or `XMLHttpRequest` call with a remote address; the existing source-level checks stay
- [X] T054 [US5] Run the clean-install network and diagnostics steps on this machine for 1.149.1 and the current stable; record in `EV/network-inspection.md` what was watched, for how long, the sampling interval, the four layers (panel requests, connection sampling, no-network run if available, source and package checks), what each cannot see, and the result; a connection or a canary hit is a finding and is fixed with a test first

**Checkpoint**: nothing leaves the machine, the diagnostic output is free of the canary, and the limits of the inspection are written down.

---

## Phase 8: User Story 6 - The maintainer can judge whether to release, and early users can give feedback (Priority: P2)

**Goal**: a checklist and a known-issues list that reflect the real state, and one place for feedback.

**Independent Test**: run `npm run release:check` and read both documents against the evidence.

### Tests for User Story 6

- [X] T055 [P] [US6] Write `SCT/release-documents.test.ts` first: the checklist parser applies `ChecklistItem.id`, `ChecklistItem.condition` (one plain sentence), `ChecklistItem.state`, `ChecklistItem.evidence`, `ChecklistItem.reason` and `ChecklistItem.owner` (a `done` row needs evidence that exists, an `open` row needs a reason and an owner, ids are unique and in order); the known-issues parser applies `KnownIssue.id`, `KnownIssue.area`, `KnownIssue.statement` (non-empty, no blame wording), `KnownIssue.effect` (one sentence), `KnownIssue.source` (the link target exists), `KnownIssue.next` (optional) and `KnownIssue.status` (an `accepted` row ends with `by <name>, <date>`); the register parser applies `OpenItem.feature`, `OpenItem.kind`, `OpenItem.text` (quoted from the source), `OpenItem.source` (the link target exists) and `OpenItem.issue` (every register line names a known issue that exists, every listed evidence file exists, a sign-off line is present); the changelog and next-release table rules of [release-documents.md](contracts/release-documents.md)
- [X] T056 [P] [US6] Write `SCT/issue-forms.test.ts` first: `GH/ISSUE_TEMPLATE/` holds `config.yml`, `defect.yml`, `limitation.yml`, `request.yml` and `question.yml`; each form has `FeedbackForm.kind` as its title prefix, `FeedbackForm.labels` of its kind, the warning text of `FeedbackForm.warning`, and the required inputs of `FeedbackForm.required inputs` (the question form needs only the first three and the question); `config.yml` sets `blank_issues_enabled: false` and links security reports to private vulnerability reporting
- [X] T057 [P] [US6] Extend `SCT/provision-plan.test.ts` first: the provisioning plan creates the labels `defect`, `limitation`, `request` and `question` when they are missing and changes nothing else

### Implementation for User Story 6

- [X] T058 [US6] Build the register once, by reading: open every `evidence/` folder and every `findings`, "not checked", "not verified" and "exceptions" table of Features 0 to 9 under `specs/`, and the unticked items in any `tasks.md` and `checklists/`; write `EV/open-items.md` in the shape of [release-documents.md](contracts/release-documents.md): first the list of every file read, then one line per open item (`OpenItem.feature`, `OpenItem.kind`, `OpenItem.text` quoted from the source, `OpenItem.source` as a link that exists, and the `KI-` id in `OpenItem.issue`), and at the end the statement that a check cannot find an item nobody recorded; include the places the product cannot run (restricted mode, virtual workspaces, web editor) and the Feature 9 gaps (no real screen-reader results, the guide not read cold, macOS and the web editor not verified, finding H-009 kept as recorded, step 6 of the accessibility walk "check by ear")
- [X] T059 [US6] Write `docs/known-issues.md` in the shape of the contract, one known issue for each register line (several lines may share one), in plain language for users, with `KnownIssue.area` and `KnownIssue.status` set; add the issues this feature finds itself (the Marketplace publisher not yet confirmed, the newcomer quick start not yet timed, the release workflow not yet run on `main`)
- [X] T060 [US6] Write `docs/release/release-checklist.md` with the version line and the eighteen minimum rows of the contract, each `done` with a link to its evidence file in `EV/` or `open` with a reason and an owner; at this point most rows are `open` for the unfinished tasks; the rows for the clean install on all four combinations and the byte-identical build in the workflow stay `open` (owner: maintainer, reason: the workflow runs only after the merge) until T073
- [X] T061 [P] [US6] Write the four issue forms and `config.yml` in `GH/ISSUE_TEMPLATE/` (T056 passes), and write `docs/next-release.md` seeded from the known-issues list; add the four labels to `SCR/provision-github.ts` (T057 passes) without running it
- [X] T062 [US6] Write the document half of `SCR/release-check.ts` (the rules of T055 and T056), make them pass; add the README links to `docs/known-issues.md`, `docs/next-release.md` and `docs/release/` (deferred from T038) and rerun `SCT/docs-links.test.ts`; run `npm run release:check` and fix what it reports
- [X] T063 [US6] Write `docs/release/publishing.md`: the maintainer's steps to publish (create or confirm the publisher, create a token, publish the package from the release candidate, tag, create the public release) with the accounts and secrets each needs **described but never stored**, and the rule that nothing is published until the checklist is complete; link it from the checklist
- [ ] T064 [US6] **Maintainer sign-off of the register** (the sign-off line of `OpenItem` in [release-documents.md](contracts/release-documents.md)): ask the maintainer to read `EV/open-items.md` and sign it complete with their name and the date; do not sign it yourself

**Checkpoint**: both documents exist and agree with the evidence; the register is waiting for the maintainer's signature.

---

## Phase 9: Polish & cross-cutting

- [X] T065 [P] Write `docs/adr/0011-packaging-and-release.md`: decisions of this feature (path mapping and no PDBs, byte-identical package from a commit-time date, one package built once and tested everywhere, documentation bound to code by checks, Preview badge on the normal channel, publishing left to the maintainer) with their alternatives; link it from the docs index and `README.md`
- [X] T066 [P] Update `docs/development.md` with the new commands and the release flow, and `docs/repository-governance.md` with the new workflow and the labels
- [X] T067 Run `npx prettier --write` over the changed files, then `npm run check` (format, lint, type check, contract freshness) and fix everything it reports without weakening any rule
- [X] T068 Run the whole of `npm test` (Linux: `xvfb-run -a npm test`) and confirm every project is green, including `tests/security`; rerun on the known runner flake after clearing `node_modules/.vite/vitest`; if `webview-unit` times out under load, rerun it alone
- [X] T069 Run `npm run build`, `npm run package`, `npm run package:verify`, `npm run release:manifest` and `npm run release:check`; run `npm audit --omit=dev --audit-level=high`; confirm nothing was added to the content policy or the runtime dependencies (spec FR-028), and that the package is still at most 15 MB
- [X] T070 Run the real-editor pass again in all four themes on 1.149.1 and the current stable (`node scripts/editor-pass.ts`) to confirm this feature changed nothing in the panel (spec FR-029), and record the result in `EV/validation.md`
- [X] T071 Fill `EV/release-readiness.md`, saying where the evidence is local (Windows, this machine) and where it waits for the workflow of T073 (the Linux combinations and the CI byte-identical build, spec SC-001 and SC-003): one verdict per area (package, reproducibility, clean install, documentation, privacy and network, release state, feedback), each with the evidence link and what was not done; confirm no critical or high finding is open (Principle VI) and that every open finding has an owner
- [X] T072 Reconcile the documents: the spec, plan, research, contracts, the guide pages and the ADR agree with what was built (Principle VII); where something was built differently, edit the plan and research and say so, without rewriting a completed earlier specification; tick the rows of `checklists/release.md` **only as the maintainer decides** and leave the rest
- [ ] T073 After the branch is merged: run the **Release candidate** workflow on `main` for the merge revision, read its result, and record it with its run address in `EV/release-readiness.md` and the checklist rows it settles (clean install on all four combinations, byte-identical build, manifest); this cannot be done before the merge because a new workflow file can be dispatched only once it is on the default branch. If it fails, the failure is a finding and is fixed with a test first
- [ ] T074 Update the Notion architecture page with this feature's facts (packaging, reproducibility, release documents, the Preview release); draft the text first and write it **only after the maintainer approves** (a page write needs approval)

---

## Dependencies & Execution Order

```text
Setup (T001–T003)
  └─ Foundational (T004–T007)
       ├─ US1 (T008–T013)       the MVP: installs and works
       │    └─ US5 (T047–T054)  adds to the same script
       ├─ US2 (T014–T029)       package, manifest, workflow
       ├─ US3 (T030–T039)       documentation bound to the product
       │    └─ US4 (T040–T046)  pictures, listing page; uses the sample and the docs links
       └─ US6 (T055–T064)       needs evidence from every other story
            └─ Polish (T065–T074)
```

- **US1** needs the sample (T006) and the zip reader only through later tasks. It is the MVP: a package that installs and works.
- **US2** is independent of US1 except that its workflow (T027) calls the clean-install script of T011 and the no-network option of T052.
- **US3** is independent of US1 and US2. T034 must run before the new pages are written, so what fails is seen first.
- **US4** needs US3's link check (T032) and the sample.
- **US5** extends `SCR/clean-install.ts`, so it comes after T011 and its tasks T050 to T052 are done one after another with T011.
- **US6** needs the findings of every story for the register (T058); T064 needs the maintainer, T073 needs the merge, T074 needs approval.
- `SCR/clean-install.ts` is edited by T011, T050, T051 and T052; `SCR/release-check.ts` by T024, T045 and T062; `SCR/package-verify.ts` by T007 and T022: those are done one after another.
- The README links to `known-issues`, `next-release` and `release/` are added in T062, not T038, because those files do not exist before US6.
- **T071** records local evidence only; the rows that need the workflow stay open until **T073**.
- Tests of a phase are written together, before their implementation tasks.

## Parallel Examples

**Foundational**: T004, T005 and T007 together, then T006.

**US1**: T008 and T009 together, then T010, T011, T012, then T013.

**US2**: T014, T015, T016, T017 and T018 together; then T019; T025 and T026 together with T020 to T024; then T027, T028, T029.

**US3**: T030, T031, T032 and T033 together; then T034, then T035, T036 and T037 together, then T038 and T039.

**US4**: T040 and T041 together, then T042 to T045.

**US5**: T047, T048 and T049 together, then T050 to T054 in order.

**US6**: T055, T056 and T057 together; T061 beside T059 and T060.

**Polish**: T065 and T066 together; T067 to T071 in order.

## Implementation Strategy

1. **MVP**: Setup, Foundational and User Story 1. Stop and check: the built package installs into an empty profile on both editors and the core path and the missing-runtime message work.
2. Add User Story 2 (a clean, small, byte-identical package with a manifest), which closes finding `R-001`.
3. Add User Story 3 (documentation bound to the product), then User Story 4 (pictures and the listing page).
4. Add User Story 5 (network and diagnostics inspection), then User Story 6 (the register, known issues, checklist, forms, publishing steps).
5. Polish: the full checks, the readiness record, the reconciliation, then the workflow run on `main` after the merge and the Notion update after approval.

Each checkpoint leaves a working extension. Commit only when the maintainer asks. Publishing, tagging and the public release are never done by this feature.
