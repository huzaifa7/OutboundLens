# Release readiness, 0.1.0

Filled on 2026-12-13 (T071), updated the same day after the release-candidate workflow (T073). The maintainer signed the register on 2026-12-13. The maintainer accepted every open known issue the same day. Publishing is the maintainer's step.

The candidate is the package of [release-candidate run 49137747345](https://github.com/huzaifa7/OutboundLens/actions/runs/49137747345) on commit `642bf7f524200eca6c47fd645a575344cd4fafb4`, `sha256 195d1361fd4fd758ad59fa2b8a73fa090764cce6e3e3727abfb856bec6b02395`. All four jobs and the verdict job passed. Nothing has been published, tagged or released.

## Verdicts

| Area | Verdict | Evidence | Not done |
| --- | --- | --- | --- |
| Package | **Passes.** 21 allowed entries, 4.2 MB of 15, no PDB, no machine path, third-party notices, a manifest naming the commit | [reproducibility](reproducibility.md) | Nothing |
| Reproducibility | **Passes.** Two checkouts gave identical packages in the workflow (SC-003) | [reproducibility](reproducibility.md) | Builds on two different operating systems |
| Clean install | **Passes** on Linux and Windows with VS Code 1.149.1 and 1.150.0 (SC-001) | [clean install](clean-install.md) | Finding R-012 was fixed after this run; a new release-candidate run is to confirm it |
| Documentation | **Passes its checks.** Lists are bound to the code, links and pictures resolve | [drift drill](doc-drift-drill.md), [validation](validation.md) | A new person with a stopwatch (SC-005, T046); a person looking at the four pictures |
| Privacy and network | **Passes.** No connection leaves the machine over every view and action, no secret in the logs, and it works with the network removed on Linux | [network inspection](network-inspection.md) | Sampling can miss a very short connection on Windows |
| Security and dependencies | **No critical or high finding open.** One approved low exception in a test tool, never shipped | [validation](validation.md), [findings](findings.md) | Nothing |
| Release state | **Passes.** Records consistent, register signed, `release:check` passes | [checklist](../../../docs/release/release-checklist.md), [register](open-items.md) | Nothing |
| Feedback | **Ready.** Forms on `main`, their four labels exist, blank issues off, private security route on | [forms](../../../.github/ISSUE_TEMPLATE/config.yml) | Nothing |

## Open findings and owners

Every finding of this feature ([findings.md](findings.md)) is fixed or worked around, with these remainders, owned by the maintainer:

- R-008: the editor's own request at startup is blocked inside the check.
- R-010: which process held the test's folder was not identified.
- R-012 (low): fixed on 2026-12-24 ([runs](https://github.com/huzaifa7/OutboundLens/actions/runs/51558081708)). The package above predates the fix.

Everything else is a [known issue](../../../docs/known-issues.md), accepted by the maintainer or fixed. None is critical or high.

## What the maintainer does next

1. Look at the four pictures in `docs/media/`.
2. Have someone new follow the quick start (T046), or accept that it has not been done.
3. Run `npm run release:check`; then follow [publishing](../../../docs/release/publishing.md) by tagging a commit of `main` that has the R-012 fix. The package above predates it.
