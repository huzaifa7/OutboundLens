# Contract: Release commands

New commands and the changes to existing ones. All run from the repository root with Node 24 and the .NET 10 SDK, as in [docs/development.md](../../../docs/development.md).

| Command | What it does | Exit codes |
| --- | --- | --- |
| `npm run package` (changed) | Builds the package as before, now with `SOURCE_DATE_EPOCH` taken from the commit time (or the value already set), with no PDB files, and with `CHANGELOG.md` and `THIRD-PARTY-NOTICES.md` copied in for the duration of packaging, as `LICENSE` already is | 0 packaged, 1 packaging failed, 2 build output missing |
| `npm run package:verify` (changed) | The existing content checks, plus: the icon, changelog, licence and third-party notices are present; no `*.pdb`; no machine path in any entry; the manifest inside the package has the version and the Preview marker | 0 valid, 1 content problems, 2 no (or more than one) package |
| `npm run release:manifest` | Writes `artifacts/outboundlens-<version>.manifest.json` from the package ([contract](release-manifest.md)); refuses an uncommitted tree unless `--allow-dirty` is given, and then records the revision `local` | 0, 1, 2 |
| `npm run release:reproduce -- <folderA> <folderB>` | Compares the packages built in two checkouts: same entries, same bytes, same manifest; names the first difference | 0 identical, 1 different, 2 input missing |
| `npm run release:check` | Version in one place; Preview marker; checklist and known-issues rules; open-items register (files read, every item carried, sign-off); changelog; next-release list; issue forms; the listing page; the pictures' record against the sample and the panel build. Links and pictures of the pages are checked by `tests/scripts-unit/docs-links.test.ts` | 0, 1, 2 |
| `npm run release:install -- --vsix <path> [--version <editor>] [--theme <name>] [--no-network]` | The clean-install check: installs the package into a throwaway profile, scans the sample, uses the graph, the inspector and source navigation, checks the missing-runtime message, the diagnostic output and the network; `--no-network` (Linux only) runs it all in an empty network namespace | 0 all passed, 1 a check failed, 2 the editor or package is missing |
| `npm run release:media` | Remakes the pictures in `docs/media/` from the sample in a real editor | 0, 2 |
| `npm run release:icon` | Remakes `src/extension/media/icon.png` from its SVG source | 0, 2 |

## Flags shared with the real-editor harness

`--version` takes `minimum` (1.149.1), `current` (the version the editor tests download) or an explicit number. `--theme` takes one of the four built-in theme names.

## Workflow

`.github/workflows/release-candidate.yml`, run by hand with the revision as its only input. Jobs: `build` (two checkouts, compare, manifest, upload), `clean-install` (matrix: Windows and Linux × minimum and current), `verdict` (fails if any job failed). Permissions: `contents: read`. No secret, no publishing step. The checked-in workflow policy test applies (actions pinned by commit, least permissions, no `pull_request_target`).

## Repository provisioning

`npm run provision:github` (existing) is extended with the four feedback labels. It stays a maintainer action.
