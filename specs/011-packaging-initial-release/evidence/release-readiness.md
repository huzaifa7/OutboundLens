# Release readiness, 0.1.0

Filled on 2026-12-13 (T071), updated the same day after the release-candidate workflow (T073). The maintainer signed the register on 2026-12-13. The maintainer accepted every open known issue the same day. **0.1.0 was published on 2026-12-24** ([Marketplace](https://marketplace.visualstudio.com/items?itemName=huzaifa-dev.outboundlens), [GitHub pre-release](https://github.com/huzaifa7/OutboundLens/releases/tag/v0.1.0)).

The published package is that of [publish run 51587140423](https://github.com/huzaifa7/OutboundLens/actions/runs/51587140423) on commit `ae3627143373c816ea5f604fae721ba96343856a`, `sha256 1243d16ca5bbbfd0b1d7122ab7e20eabd2206b58669a1be69cbdff46b136bd7e`. The gate, the build, all four install jobs and the verdict passed, the maintainer approved the `marketplace` environment, and the same package was published. The figures in the verdicts below were first taken on the earlier candidate ([run 49137747345](https://github.com/huzaifa7/OutboundLens/actions/runs/49137747345)).

## Verdicts

| Area | Verdict | Evidence | Not done |
| --- | --- | --- | --- |
| Package | **Passes.** 21 allowed entries, 4.2 MB of 15, no PDB, no machine path, third-party notices, a manifest naming the commit | [reproducibility](reproducibility.md) | Nothing |
| Reproducibility | **Passes.** Two checkouts gave identical packages in the workflow (SC-003) | [reproducibility](reproducibility.md) | Builds on two different operating systems |
| Clean install | **Passes** on Linux and Windows with VS Code 1.149.1 and 1.150.0 (SC-001) | [clean install](clean-install.md) | Finding R-012 was fixed afterwards and confirmed by the [publish run](https://github.com/huzaifa7/OutboundLens/actions/runs/51587140423) |
| Documentation | **Passes its checks.** Lists are bound to the code, links and pictures resolve | [drift drill](doc-drift-drill.md), [validation](validation.md) | A new person with a stopwatch (SC-005, T046); a person looking at the four pictures |
| Privacy and network | **Passes.** No connection leaves the machine over every view and action, no secret in the logs, and it works with the network removed on Linux | [network inspection](network-inspection.md) | Sampling can miss a very short connection on Windows |
| Security and dependencies | **No critical or high finding open.** One approved low exception in a test tool, never shipped | [validation](validation.md), [findings](findings.md) | Nothing |
| Release state | **Passes.** Records consistent, register signed, `release:check` passes | [checklist](../../../docs/release/release-checklist.md), [register](open-items.md) | Nothing |
| Feedback | **Ready.** Forms on `main`, their four labels exist, blank issues off, private security route on | [forms](../../../.github/ISSUE_TEMPLATE/config.yml) | Nothing |

## Open findings and owners

Every finding of this feature ([findings.md](findings.md)) is fixed or worked around, with these remainders, owned by the maintainer:

- R-008: the editor's own request at startup is blocked inside the check.
- R-010: which process held the test's folder was not identified.
- R-012 (low): fixed on 2026-12-24 ([runs](https://github.com/huzaifa7/OutboundLens/actions/runs/51558081708)).

Everything else is a [known issue](../../../docs/known-issues.md), accepted by the maintainer or fixed. None is critical or high.

## What is left

- A timed first run of the quick start by a new person (T046), accepted as not done in KI-016.
