# Research: Packaging, Documentation and Initial Release

Decisions for Feature 10. Each was checked against the repository on 2026-12-12. Where a measurement was taken, the figures are given.

## R1. Reproducible package

**Decision**: Build with a fixed archive date and a source-path map, and prove it by comparing two builds.

- `SOURCE_DATE_EPOCH` is set to the commit time (`git log -1 --format=%ct`). The packaging tool (`vsce` 4.1.1) then sorts the entries and gives every entry that time.
- The analyzer is published with `ContinuousIntegrationBuild=true` (which turns on source-path mapping), so no build-machine path ends up in a DLL or PDB.
- The proof is two builds from two separate clean checkouts at different folder paths, compared entry by entry.

**Measured**:

- Two `npm run build` runs in the same folder gave 21 `dist` files with identical hashes (the extension, panel and analyzer output are deterministic on one machine).
- Two `npm run package` runs without a date gave different archives (`b822…` and `7eb4…`): only the entry times differ.
- Two runs with `SOURCE_DATE_EPOCH` set gave byte-identical archives.
- **Gap found**: `OutboundLens.Analyzer*.dll` and `*.pdb` in the package contain the build machine's absolute path, with the user name (`C:\Users\<name>\dev\OutboundLens\src\analyzer\…\obj\Release\…`), and the PDB holds a source-link map with the commit. A build in another folder or on another machine would differ, and the package leaks a name, which FR-003 forbids.

**Rationale**: Content equality on one machine is not reproducibility. Two checkouts in different folders is the cheapest honest test of the claim, and it exposes path leaks.

**Alternatives considered**: Only compare `dist` file hashes (misses the archive and manifest); rely on `Deterministic=true` already in `Directory.Build.props` (it is on, and the paths still leak, because determinism does not remove the path unless the path map is on); build in a container (heavier, and the CI runner is already clean).

## R2. Keep PDB files out of the package

**Decision**: Do not ship `*.pdb`. Exclude them in `.vscodeignore` and make the package check fail if one appears (spec FR-003, SC-010).

**Rationale**: The analyzer runs fine without them (5 PDBs, about 275 KB in total, are only for debugging), and they carry the source-link map. A diagnostic report that needs a stack trace with line numbers is not a feature of this release. If it becomes one, the PDBs can ship with mapped paths.

**Alternatives considered**: Ship PDBs with mapped paths (adds size and little value now); strip only at publish time (hides what the tested package contains).

## R3. Package metadata and listing

**Decision**: Extend `src/extension/package.json` with `preview: true`, `keywords`, `icon`, `galleryBanner`, `bugs`, `homepage`, and a `categories` value of `Visualization`. Set `publisher` to `huzaifa-dev`, the maintainer's publisher (given 2026-12-13; the plan first assumed `outboundlens`) and `private: true` (the `vsce` version in use does not refuse to package or publish a private manifest).

**Rationale**: `preview: true` is what makes the Marketplace show the Preview badge (clarification of 2026-12-12, FR-007). `bugs.url` points to the issue tracker (FR-025). The icon must be a PNG; the Marketplace does not accept an SVG icon.

**Settled outside the repository**: the publisher `huzaifa-dev` exists and the maintainer says it is theirs. The package cannot show this. It is a release-checklist item with the maintainer as owner (FR-027).

**Alternatives considered**: A pre-release channel (rejected in the clarification); no `qna` change (the Questions tab is left on; feedback is directed to issues by the listing text).

## R4. Icon

**Decision**: Keep an SVG source in `docs/media/source/` and commit the 256 × 256 PNG at `src/extension/media/icon.png`. A script renders it with the same headless browser the measuring scripts use, on demand; CI does not regenerate it.

**Rationale**: PNG output from a browser is not guaranteed byte-stable across browser versions, so the PNG is a committed asset, which keeps the build reproducible. The source lets anyone remake it.

**Alternatives considered**: Generate at build time (breaks reproducibility); an image-library dependency (a new runtime tool for one file; rejected under Principle VI).

## R5. Clean-install check

**Decision**: A new script installs the built package into a throwaway extensions folder and user-data folder with the editor's own command line, launches that editor, and drives it with the same debugging-protocol harness as `scripts/editor-pass.ts` (reusing `launch`, with an option that loads the installed extension instead of `--extensionDevelopmentPath`). It runs the core path: activation, **OutboundLens: Open**, scan of the sample, select a node, open the inspector, open a source evidence link, and read the result.

**Rationale**: The existing real-editor pass uses the development tree, so it cannot show that the package is complete. Installing the package is the only way to find a missing file. The harness exists and was proven on 1.149.1 and 1.150.0 in Feature 9.

**Platforms**: the matrix is {minimum, current stable} × {Windows, Linux}, run against one package built once on Linux (the package is not platform-specific: the analyzer is not self-contained).

**Alternatives considered**: `@vscode/test-electron` with the installed package (it also installs from a path, but it runs Mocha tests inside the host and cannot read the panel's page, which the check needs); a manual install (not repeatable).

## R6. Missing .NET runtime

**Decision**: The existing diagnostic `analyzer.runtime_not_found` stays the mechanism. The clean-install check sets `outboundLens.dotnetPath` (machine scope) in the throwaway profile to a path that does not exist and requires the panel to show a message that names the .NET 10 runtime and links to the requirements page. The text and link are added if they are not already there (FR-010).

**Rationale**: Setting an absolute bad path is deterministic on every platform and needs no change to the machine's `PATH`.

**Alternatives considered**: Removing `dotnet` from `PATH` (platform-specific, and the editor may find it elsewhere).

## R7. Network and data-flow inspection

**Decision**: Four layers, each failing the check on its own:

1. **Panel**: the existing request log of the real-editor harness; any request outside the editor's own resource host fails (already used in Feature 9).
2. **Extension host and analyzer**: during the scan and the use of every view, the check samples the open network connections of the editor's process tree (Windows: `Get-NetTCPConnection` by owning process; Linux: `ss -tnp`) and fails on any connection that is not to the local machine.
3. **No-network run (Linux)**: the clean-install check also runs inside an empty network namespace (`unshare -rn`). The scan must still complete, which shows that nothing needed the network.
4. **Source and package**: the existing no-egress source test, plus a check that the published analyzer does not reference the networking assemblies (`System.Net.Http`, `System.Net.Sockets`) other than as pulled in by the runtime.

**The editor's own traffic (finding R-008)**: VS Code reads from `main.vscode-cdn.net` at startup with or without the extension. The check makes that host unresolvable for the editor's network stack and keeps the rule for every process. On Linux the editor also downloads its spell-check dictionary from `redirector.gvt1.com` (finding R-011), handled the same way.

**Honest limit**: sampling can miss a connection shorter than the sample interval; layer 3 and the source checks cover that gap, and the report states it.

**Alternatives considered**: A packet capture (needs privileges on CI runners); a proxy that records requests (the extension host does not use the proxy for every call, so a clean log would prove little).

## R8. Diagnostic output

**Decision**: The OutboundLens output channel (`createOutputChannel('OutboundLens', { log: true })`) is the diagnostic output. The guide says how to open it, what it holds, and what to remove. The clean-install check scans the fixture that carries the canary secret, reads the profile's log folder afterwards, and fails if the canary appears in any file.

**Rationale**: The editor writes the channel into the profile's `logs` folder, so the check reads exactly what a user would be asked to attach.

## R9. Documentation checked against the product

**Decision**: Reuse the detailed pages that exist (`docs/configuration-discovery.md`, `source-discovery.md`, `application-attribution.md`, `dependency-classification.md`) and add one short page, `docs/supported.md`, that lists repository types, file formats, exclusions, categories and limits and links to them. Three kinds of check keep them true:

- **Categories**: a Node test compares the category names in the pages with `src/contracts/schemas/category.schema.json`.
- **Skipped folders, configuration file names, recognised types and members**: a C# unit test in the analyzer's test project compares the pages with the code's own lists (`WorkspaceWalker`, `ConfigFile`, `PatternCatalogue`) so that a type added to the catalogue without a documentation entry fails. These lists are `internal`; the test project already sees internals through the project's setup (checked at task time).
- **Links and pictures**: a Node test checks every relative link and image in the pages exists, and every image has non-empty alternative text.

**Rationale**: Principle II and the spec (FR-016) ask for a check that fails when the pages and the product disagree. Putting the comparison next to the code that owns the list avoids a second copy of the list.

**Alternatives considered**: Generating the pages from the code (the pages are written for people and carry limits and examples; generating them would lose that); a script that parses C# source with regular expressions (brittle).

## R10. Sample repository

**Decision**: A new `samples/shop-demo/` folder at the repository root, invented from scratch: three deployable applications (a web API, a worker, a function app), one shared library, and settings and code that give one dependency in each category, one dependency used by two applications (one node with a line from each; this is not the product's **Shared** section, which holds library dependencies that no application has), and one project whose type cannot be told (shown as needing review). All names and addresses end in `.invalid` or `.example`, and values are obviously fake.

**Rationale**: The fixtures under `tests/fixtures` are test inputs, several hostile on purpose, and are not meant to be read by a newcomer. A sample for people is a different thing. An analyzer integration test scans it and asserts the counts, so the sample cannot silently stop working.

**Alternatives considered**: Reuse `tests/fixtures/attribution/samples/Shop.Sample` (it was written to test rules, not to teach); ship the sample inside the package (it would grow the package and put fake secrets in the shipped files; the listing links to the repository folder instead).

## R11. Pictures

**Decision**: Still pictures only (PNG), taken in the real editor from the sample with the harness: the graph, the graph with the inspector open, and the list view, in the Dark Modern theme, plus the graph in Light Modern. A script remakes them. They live in `docs/media/`, are referenced from the listing README and the docs, and are **not** in the package (the packaging tool rewrites relative image links to the repository's address). Each has alternative text.

**Rationale**: The spec accepts "pictures or short animations". An animation needs an encoder, which would be a new tool for little value, and the story is told as well by three pictures. Keeping images out of the package keeps the package small and reproducible.

**Consequence**: the listing images load from the repository, so the repository must be public when the listing is published. The release checklist records that.

**Staleness (FR-022)**: a small record, `docs/media/media.json`, keeps the hash of the sample and of the panel's built script and style files at the time the pictures were made. A check in `release-check.ts` fails when the panel hash differs from the record, until `release:media` is run again or the record carries an `unaffectedSince` entry with a reason and a name. Pixel-by-pixel comparison was rejected: it fails on every font or anti-aliasing change.

**Alternatives considered**: GIF through a screen-recording tool (a new dependency and large files); images inside the package (about 0.5 MB more and nothing gained).

## R12. Release candidate build

**Decision**: A new manual workflow, `release-candidate.yml`, with `contents: read` only and no secrets:

1. Build job: check out the chosen revision; set `SOURCE_DATE_EPOCH`; build and package; check out the same revision again in a second folder and package again; compare the two archives entry by entry (and byte for byte); write the release manifest; upload the bundle (package, manifest, third-party list, checksums).
2. Clean-install job: for each {OS} × {minimum, current stable}, download the package from the build job and run the clean-install and network checks.
3. A last job fails the run if any job failed and does nothing else. It never publishes.

**Rationale**: One package, built once and tested everywhere, is the artefact that would be published. Pinning actions by commit and the least permissions follow the existing workflow policy test.

**Alternatives considered**: Run on every push (too slow and not needed for a candidate); build separately on each OS (would then have to prove cross-OS equality, which the spec does not ask for).

## R13. Release manifest

**Decision**: One JSON file per candidate: version, revision, build date (the commit time), every package entry with its size and SHA-256, the package's own SHA-256, and the third-party list. The format is in [contracts/release-manifest.md](contracts/release-manifest.md).

**Rationale**: It is the "list of its contents with checksums" of FR-006 and the thing a later audit compares a published package against.

## R14. Third-party notices in the package

**Decision**: Extend `scripts/third-party.ts` so the list also covers the NuGet packages that ship in the analyzer folder (read from `OutboundLens.Analyzer.deps.json`, with the licence expression from each package's `.nuspec`). An MIT package that ships no licence file gets the copyright line of its own source with the MIT terms; any other package without a licence file fails packaging (finding R-004). The result is written into the package as `THIRD-PARTY-NOTICES.md` at packaging time (as `LICENSE` is already copied) and into the manifest.

**Rationale**: The panel's bundle already has a legal file; the Roslyn assemblies (about 10 MB, the largest part of the package) have none. Shipping code without its notice is a licence problem.

**Alternatives considered**: A standard software bill of materials (Feature 9's research left a standard software bill of materials as an option for this release; it is rejected here because it needs a new tool and the manifest already lists every component with its licence).

## R15. Version in one place

**Decision**: `src/extension/package.json` `version` is the source. A script, `scripts/release-check.ts`, compares it with the root `package.json`, the top entry of `CHANGELOG.md`, the version line of the release checklist, of the known-issues list and of the listing page, the version in the manifest, and the manifest inside the built package; it also fails if the version is 1.0 or later, or `preview` is not `true`, until a recorded decision changes that rule (FR-004, FR-007, SC-009).

**Rationale**: Four places is how the spec states it, and these are the four where a version is written down by hand.

## R16. Release checklist and known issues

**Decision**: Two Markdown files with a fixed table, `docs/release/release-checklist.md` and `docs/known-issues.md`, and a checker (part of `release-check.ts`):

- A checklist row that is **done** must link to evidence that exists; a row that is **open** must have a reason and an owner (FR-023).
- Every row of Feature 9's "not checked" table in the hardening report, and every finding recorded as "no change", appears in the known-issues list (SC-008). The earlier features' open items are collected once, by hand, into a register (`specs/011-packaging-initial-release/evidence/open-items.md`) that lists where each one came from; the checker then requires every register line to appear in the known-issues list.

**Rationale**: A check can enforce "nothing is ticked without evidence" and "nothing in the register is dropped"; it cannot find an unrecorded problem, which is why the register is made by reading the evidence of Features 0 to 9 once.

**Register completeness (FR-024)**: the register begins with a list of the evidence files read (every `evidence/` folder and every spec's findings and "not checked" tables for Features 0 to 9), and ends with the maintainer's sign-off line (name, date). `release-check.ts` fails when a listed file does not exist, when a register item has no known issue, or when the sign-off is missing. It cannot find an item that was never written down; the register and the page both say that.

**As built**: the document rules are in `scripts/lib/release-documents.ts` and the form rules in `scripts/lib/issue-forms.ts`; `release-check.ts` runs them. The check also requires each of the eighteen conditions of the checklist by its words. It fails while the register is unsigned.

**Alternatives considered**: Generate the known-issues page from the register (the page is read by users and needs plain wording); a database of issues (not needed for one release).

## R17. Feedback

**Decision**: GitHub issue forms in `.github/ISSUE_TEMPLATE/` for defect, limitation, request and question, and a `config.yml` that turns off blank issues and links security reports to the private reporting address. Each form asks for the version, editor version, theme and steps, and shows what never to include. A test checks every form has these fields and the warning, and that `config.yml` points to private reporting. The four labels are added to the repository provisioning plan (`scripts/provision-github.ts`) so the maintainer creates them with the existing command.

**Rationale**: FR-025 and the 2026-12-12 clarification. A form can carry the warning in front of the person typing; a document cannot.

## R18. Listing README and the repository README

**Decision**: `src/extension/README.md` is the listing page: what it does, three pictures, quick start on the sample, requirements, a short privacy statement, a short limits statement, the status ("early release, 0.1.0"), and links to the full pages. The repository README's stale status line ("Feature 5") is replaced. `CHANGELOG.md` at the repository root is copied into the package at packaging time.

**Rationale**: The Marketplace shows the extension folder's README, and it is the first thing an early user reads.

## R19. What is not decided here

Publishing, the publisher account and its token, the public release and its tag: maintainer actions, described in `docs/release/publishing.md` without any secret (FR-027).
