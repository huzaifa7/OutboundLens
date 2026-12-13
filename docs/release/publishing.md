# Publishing a release

For the maintainer. Pushing a version tag starts the **Publish** workflow ([ADR 0012](../adr/0012-publish-on-tag.md)). It builds and tests the tagged commit, waits for your approval, and publishes that same package.

**Publish nothing until every row of the [release checklist](release-checklist.md) is done, or what is open is accepted in [known issues](../known-issues.md) with your name and the date.**

Never put a token, a password or an account detail in the repository, in a workflow, in an issue or in a command that is saved. The workflow needs none.

## Set up once

1. **GitHub environment.** In the repository's **Settings > Environments**, create `marketplace`. Add yourself as a required reviewer, and limit deployments to tags matching `v*`. Do this before the first tag: GitHub creates a missing environment with no protection.
2. **Trusted publishing.** Sign in to the publisher `huzaifa-dev`: <https://marketplace.visualstudio.com/manage/publishers/huzaifa-dev>. It must match `publisher` in `src/extension/package.json`. Open **Trusted Publishing**, and create a policy with repository owner `huzaifa7`, repository `OutboundLens`, workflow `publish.yml` and environment `marketplace`.

## Before the release

1. Set the version and its `CHANGELOG.md` entry, and merge everything into `main`.
2. Create the feedback labels if they are missing: `npm run provision:github -- --dry-run`, read the plan, then run it without `--dry-run`.
3. Read [the register](../../specs/011-packaging-initial-release/evidence/open-items.md) and the known issues, and accept or fix what is open.
4. Run `npm run release:check`. It must pass.

## Publish

1. Tag the commit on `main` with the version, and push the tag: `git tag v0.1.0` then `git push origin v0.1.0`.
2. In GitHub Actions, wait for the **Publish** run to reach the `publish` job. It stops there for your approval. The candidate's jobs must all have passed.
3. Approve the deployment to `marketplace`. The package is published with the **Preview** badge. This cannot be undone.
4. Create the GitHub release for the tag: attach the run's package, its manifest, `SHA256SUMS` and the third-party list, and use the entry of `CHANGELOG.md` as its notes. Mark it as a pre-release.

## By hand, if the workflow cannot publish

Run **release-candidate** for the commit, download the package and `SHA256SUMS`, check them with `sha256sum -c SHA256SUMS`, and upload that file on the publisher page. Do not rebuild. Then tag the same commit.

## If something is wrong afterwards

Unpublish or deprecate the version on the publisher page, say why in the issue tracker, and release a new version. Never replace the file of a published version. A security problem is handled as `SECURITY.md` says.
