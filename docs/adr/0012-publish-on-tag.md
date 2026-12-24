# ADR 0012: Publishing on a version tag

- **Status:** Accepted
- **Date:** 2026-12-13
- **Replaces:** the "publishing is done by the maintainer by hand" decision of [ADR 0011](0011-packaging-and-release.md)

## Context

Feature 10 stopped at a release candidate, with publishing left to the maintainer (spec FR-027). The maintainer has now asked for the pipeline to publish a tagged version. Azure DevOps has retired the global personal access tokens that publishing used, and the Marketplace offers Trusted Publishing for GitHub Actions.

## Decisions

| Decision                                                                                                                                          | Why                                                | Rejected                                                               |
| ------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------- | ---------------------------------------------------------------------- |
| **A pushed tag `v<version>` on a commit of `main` starts publishing.** The tag must equal the extension's version, and `release:check` must pass. | One deliberate act, tied to reviewed code.         | Publishing on every merge; a typed version.                            |
| **The release-candidate workflow builds and tests the tagged commit, and that package is published.** The publish job does not rebuild.           | What is tested is what is published (ADR 0011).    | Publishing a package from an earlier run, which may be another commit. |
| **The maintainer approves the `marketplace` environment before anything is sent.**                                                                | Publishing cannot be undone.                       | Publishing as soon as the tests pass.                                  |
| **Trusted Publishing (`vsce publish --oidc`).** Only the publish job may request the identity, and it runs no install scripts.                    | No secret is stored or rotated.                    | A stored personal access token; an Entra ID application.               |
| **The workflow creates no tag and no GitHub release.**                                                                                            | It needs no permission to write to the repository. | Giving a job `contents: write`.                                        |

## Consequences

- The environment and the Marketplace policy are set up once, by hand ([publishing](../release/publishing.md)). Without the environment's reviewer, a tag would publish with no approval.
- One workflow may request an identity token; the policy test allows that in `publish.yml` only.
- First run: [0.1.0 was published](https://github.com/huzaifa7/OutboundLens/actions/runs/51587140423) on 2026-12-24, which was also the extension's first publication.
