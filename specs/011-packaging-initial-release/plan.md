# Implementation Plan: Packaging, Documentation and Initial Release

**Branch**: `011-packaging-initial-release` | **Date**: 2026-12-12 | **Spec**: [spec.md](spec.md)

**Input**: Feature specification from `/specs/011-packaging-initial-release/spec.md`

## Summary

The package already builds (`npm run package`) and is checked for forbidden content (`npm run package:verify`). This feature makes it a release: reproducible, proved to install and work in a clean editor, documented truthfully, and judged by a checklist and a list of known issues that reflect the real state. It adds no analysis, graph or panel behaviour (spec FR-029).

- **A real finding first.** Two builds on one machine give identical files, but the shipped analyzer DLLs and PDBs carry the build machine's absolute path, with the user name, so the package is not clean (FR-003) and a build in another folder would differ (research R1). The fix is a source-path map, no PDBs in the package, and a fixed archive date taken from the commit; the archive then comes out byte-identical.
- **Reproducibility is proved, not assumed.** A command compares two packages built from two clean checkouts in different folders, entry by entry and byte by byte (FR-005, SC-003). The release workflow runs it.
- **Clean install is proved on the built package**, not the development tree: a script installs the package into an empty profile with the editor's own command line and drives the editor with the Feature 9 harness through the core path, the missing-runtime message, the diagnostic output and the network (FR-008 to FR-010, FR-026). It runs on {minimum, current} × {Windows, Linux}.
- **Documentation is bound to the product.** The existing detailed pages are kept and one short page, `docs/supported.md`, lists what is supported, excluded, reported and limited. Tests compare the pages with the code's own lists (categories, skipped folders, file names, recognised types), and fail when they differ (FR-016).
- **A sample and pictures.** An invented sample repository, `samples/shop-demo/`, shows every kind of result; pictures are taken from it in a real editor by a script (FR-020 to FR-022).
- **Release state is written down and checked.** A release checklist, a known-issues list and a register of the open items of Features 0 to 9, with a checker that refuses a "done" without evidence and a dropped open item (FR-023, FR-024).
- **Feedback** goes to the issue tracker through four issue forms; **publishing** is left to the maintainer, with the steps written and no secret in the repository (FR-025, FR-027).

## Technical Context

**Language/Version**: TypeScript 5 on Node 24 (scripts, tests, extension); C# on .NET 10 (the analyzer; only its build settings and one documentation test change)

**Primary Dependencies**: Existing only: `@vscode/vsce` 4.1.1 (packaging), Vitest, the Feature 9 editor harness (`scripts/editor-pass.ts`, the debugging protocol over a WebSocket), xUnit v3. No new dependency. No new runtime dependency in the package (FR-028)

**Storage**: Files only. The manifest, checklist, known-issues list, register and pictures are committed or workflow outputs

**Testing**: Vitest (new files in `scripts-unit` for the scripts and documents), xUnit (documentation drift in the analyzer's test project; sample scan in the integration project), the real-editor clean-install script, and the release workflow

**Target Platform**: VS Code 1.149 (minimum) and the current stable, on Windows and Linux. macOS and the web editor are not verified (carried from Feature 9)

**Project Type**: VS Code extension with a local .NET analyzer and a Webview. This feature is about the build, the documents and the checks around them

**Performance Goals**: The clean-install check finishes in under 5 minutes per combination; the reproducibility build adds one more build to the release workflow. No product speed changes

**Constraints**: Security controls are never weakened (FR-028); no secret, token or account detail in the repository (FR-027); the package holds no machine path and no PDB; the release workflow cannot publish; the package stays under 15 MB (it is 12.6 MB now, mostly Roslyn)

**Scale/Scope**: One package, 4 editor/OS combinations, about 13 documentation pages, 3 sample applications, 3 to 4 pictures, 4 issue forms, about 18 checklist rows

## Constitution Check

| Principle | Check | Before research | After design |
| --- | --- | --- | --- |
| I — Product integrity | No node, relationship or result changes (FR-029). The documentation states the narrow boundary and widens nothing. | Pass | Pass |
| II — Evidence-based analysis | The documentation says the analysis is static and ambiguous results are shown as such; it is checked against the product (R9). | Pass | Pass |
| III — Local-first privacy and security | A privacy page, four layers of network inspection and a canary check of the diagnostic output prove nothing leaves the machine (R7, R8). The build-machine path leak is closed (R1). No secret or account detail is stored (R19). | Pass | Pass |
| IV — Architectural discipline | The package keeps the extension, analyzer and panel separate. Only analyzer build settings change; no code moves. | Pass | Pass |
| V — Test-first engineering | Every new script and document rule gets a failing test first; each documentation check is shown to fail before the page is right (tasks order). | Pass | Pass |
| VI — Quality and operational excellence | Required checks stay required. Third-party code is listed with licences, including the Roslyn assemblies that had no notice (R14). A new workflow follows the existing policy test. No new dependency. | Pass | Pass |
| VII — Specification and change governance | The checklist and known-issues list carry the open items of Features 0 to 9 and may not hide them (R16). Completed specifications are not rewritten. | Pass | Pass |

No violations; the Complexity Tracking table is not needed.

## Project Structure

### Documentation (this feature)

```text
specs/011-packaging-initial-release/
├── plan.md              # This file
├── research.md          # Phase 0: decisions R1 to R19
├── data-model.md        # Phase 1: manifest, checklist, known issue, register, claims, sample, forms
├── quickstart.md        # Phase 1: how to run and judge everything
├── contracts/
│   ├── release-manifest.md
│   ├── release-documents.md
│   └── release-commands.md
├── checklists/requirements.md
├── evidence/            # Written during implementation: open-items.md, validation.md, repro and install results
└── tasks.md             # Phase 2 (/speckit-tasks)
```

### Source Code (repository root)

```text
.github/
├── ISSUE_TEMPLATE/                  # NEW: config.yml, defect.yml, limitation.yml, request.yml, question.yml
└── workflows/release-candidate.yml  # NEW: build twice and compare, manifest, clean install matrix, verdict; no publish

CHANGELOG.md                         # NEW: copied into the package at packaging time
docs/
├── supported.md                     # NEW: what is supported, excluded, reported and limited, with links
├── privacy.md                       # NEW: what runs locally, what is stored, logged, sent (nothing)
├── reporting-problems.md            # NEW: the diagnostic output, what to remove, where to report
├── known-issues.md                  # NEW
├── next-release.md                  # NEW
├── release/
│   ├── release-checklist.md         # NEW
│   └── publishing.md                # NEW: the maintainer's steps, no secrets
└── media/                           # NEW: pictures (+ source/ for the icon SVG)
samples/shop-demo/                   # NEW: the invented sample repository
scripts/
├── package-vsix.ts                  # CHANGED: SOURCE_DATE_EPOCH, no PDB, copy changelog and notices
├── package-verify.ts                # CHANGED: new required entries, no PDB, no machine path, manifest check
├── third-party.ts                   # CHANGED: also the NuGet packages shipped in the analyzer folder
├── release-manifest.ts              # NEW
├── release-reproduce.ts             # NEW
├── release-check.ts                 # NEW: version, documents, forms, links and pictures
├── clean-install.ts                 # NEW: the clean-install, runtime, diagnostics and network check
├── capture-media.ts                 # NEW: the pictures from the sample
├── make-icon.ts                     # NEW
└── lib/                             # NEW helpers: zip entries, path-leak scan, connections and processes, diagnostic output, pictures, listing page, release documents, issue forms
Directory.Build.props                # CHANGED: ContinuousIntegrationBuild and PathMap for the published analyzer
src/extension/
├── package.json                     # CHANGED: preview, keywords, icon, galleryBanner, bugs, homepage, categories
├── README.md                        # CHANGED: the listing page
├── .vscodeignore                    # CHANGED: allow icon, changelog, notices; exclude *.pdb
└── media/icon.png                   # NEW
tests/
├── scripts-unit/                    # NEW: release-*, clean-install helpers, docs links, issue forms, documents
├── analyzer-unit/…/                 # NEW: DocumentationDriftTests (types, folders, file names)
├── analyzer-integration/…/          # NEW: SampleScanTests
└── security/                        # CHANGED: no-egress extended; package has no machine path
```

**Structure Decision**: Scripts and tests go where Features 8 and 9 put theirs (`scripts/`, `tests/scripts-unit/`). The documents sit with the other documentation under `docs/`; the release-only ones are in `docs/release/`. The sample is at the top level because it is meant to be read and opened by a person, unlike the test fixtures.

## Complexity Tracking

No constitution violations to justify.
