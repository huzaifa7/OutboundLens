# Release readiness, 0.1.0

Filled on 2026-12-13 (T071). **Not ready to publish.** What can be shown on one Windows machine passes. What needs the release-candidate workflow, a new person or the maintainer is still open.

All figures here are local: Windows 11, an elevated session, the uncommitted tree of branch `011-packaging-initial-release`. Nothing has been published, tagged or released.

## Verdicts

| Area | Verdict | Evidence | Not done |
| --- | --- | --- | --- |
| Package | **Passes locally.** 21 allowed entries, 4.0 MB of 15, no PDB, no machine path, third-party notices | [reproducibility](reproducibility.md), [validation](validation.md) | A manifest naming a commit: the tree is uncommitted |
| Reproducibility | **Shown locally, not in CI.** Two checkouts in different folders gave identical bytes, on an earlier tree of this feature | [reproducibility](reproducibility.md) | The comparison in the workflow (SC-003, T073); two different machines or operating systems |
| Clean install | **Passes on Windows** with VS Code 1.149.1 and 1.150.0, 27 of 27 steps each | [clean install](clean-install.md) | Linux, both versions (SC-001, T073) |
| Documentation | **Passes its checks.** Lists are bound to the code, links and pictures resolve | [drift drill](doc-drift-drill.md), [validation](validation.md) | A new person with a stopwatch (SC-005, T046); a person looking at the four pictures |
| Privacy and network | **Passes on Windows.** No connection leaves the machine over every view and action; no secret in the logs | [network inspection](network-inspection.md) | The scan with the network removed, which needs Linux (T052, T073). Sampling can miss a connection shorter than a second |
| Security and dependencies | **No critical or high finding open.** One approved low exception in a test tool, never shipped | [validation](validation.md), [findings](findings.md) | Alerts were read for `main`; this branch gets CodeQL and dependency review on its pull request |
| Release state | **Records consistent, register unsigned.** `release:check` fails on the signature only | [checklist](../../../docs/release/release-checklist.md), [register](open-items.md) | The signature (T064); the Marketplace publisher; acceptance or closing of the open known issues |
| Feedback | **Forms written**, blank issues off, private security route on | [forms](../../../.github/ISSUE_TEMPLATE/config.yml) | The labels `defect`, `limitation` and `request` do not exist yet (`provision:github`); the forms appear only after the merge |

## Open findings and owners

Every finding of this feature ([findings.md](findings.md)) is fixed or worked around, with these remainders, owned by the maintainer:

- R-008: the editor's own request at startup is blocked inside the check.
- R-010: which process held the test's folder was not identified.

Everything else open is a [known issue](../../../docs/known-issues.md), owned by the maintainer. None is critical or high.

## What the maintainer does next

1. Look at the four pictures in `docs/media/`, read [the register](open-items.md) and sign it.
2. Commit, open the pull request and merge it.
3. Run `npm run provision:github -- --dry-run`, then without `--dry-run`.
4. Run the **release-candidate** workflow on `main` (T073) and record its run address here and in the checklist.
5. Have someone new follow the quick start (T046).
6. Follow [publishing](../../../docs/release/publishing.md) when the checklist is complete.
