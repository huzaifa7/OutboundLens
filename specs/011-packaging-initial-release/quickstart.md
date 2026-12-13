# Quickstart: validating Feature 10

How to run and judge everything. What each check must prove is in [contracts/release-commands.md](contracts/release-commands.md) and [contracts/release-manifest.md](contracts/release-manifest.md).

## Prerequisites

Node 24 with npm 11, the .NET 10 SDK, Git, and the VS Code builds the editor tests download (1.149.1 and the current stable). On Linux, Xvfb. Run `npm run setup` once.

## 1. The ordinary gates still pass

```sh
npm run check
npm test        # Linux: xvfb-run -a npm test
```

Expected: every project green, including the new documentation, release-document and issue-form tests.

## 2. Build and verify the package

```sh
npm run build
npm run package
npm run package:verify
npm run release:manifest
npm run release:check
```

Expected: the package in `artifacts/`, no PDB and no machine path in it, the icon, changelog, licence and third-party notices inside, and a manifest next to it. `release:check` prints the version once and reports every document consistent.

## 3. Reproducibility (spec FR-005, SC-003)

Check out the same revision into two different folders, build and package in each, then:

```sh
npm run release:reproduce -- <folderA> <folderB>
```

Expected: exit 0, "identical". To see it fail: add a line to a file in one folder before building; the command names the differing entry.

## 4. Clean install in a clean profile (FR-008, FR-009, SC-001, SC-002)

```sh
npm run release:install -- --vsix artifacts/outboundlens-0.1.0.vsix --version minimum
npm run release:install -- --vsix artifacts/outboundlens-0.1.0.vsix --version current
```

Expected for each: the package installs into an empty profile, the sample scans, a node is selected, the inspector opens, a source line opens in the editor, the diagnostic output holds no canary secret, and no connection or request leaves the machine. On Linux, add the no-network run (the release workflow does this).

## 5. Missing runtime (FR-010, SC-007)

The `release:install` run in step 4 includes it. Expected: with `outboundLens.dotnetPath` set to a path that does not exist, the panel names the .NET 10 runtime and links to the requirements; it does not hang and shows no empty graph.

## 6. Documentation matches the product (FR-016, SC-004)

`npm test` runs the checks. To see one fail: add a category name to `docs/dependency-classification.md` that the product does not have, or remove a skipped folder from `docs/configuration-discovery.md`; expect a failure naming the page.

## 7. Sample and pictures (FR-020 to FR-022, SC-005)

```sh
npm run release:media
```

Expected: the pictures in `docs/media/` are remade from the sample and look like the product. Follow the quick start in `src/extension/README.md` on the sample from a clean install, with a stopwatch: the graph and the inspector in under 10 minutes (needs a person who has not seen the product; record who and when in the validation file).

## 8. The release candidate

Run the **Release candidate** workflow for the revision. Expected: green; the bundle holds the package, the manifest and the third-party list; nothing is published.

## 9. Judge the release

Open `docs/release/release-checklist.md` and `docs/known-issues.md`. Expected: every row done with evidence or open with a reason and an owner; every item of the open-items register carried by a known issue.

## What cannot be run here

Publishing (a maintainer action), the Marketplace publisher account, macOS and VS Code for the Web, and the newcomer read of the quick start are recorded in the validation file with what was done instead.
