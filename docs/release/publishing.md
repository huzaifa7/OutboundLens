# Publishing a release

For the maintainer. Nothing here is automated, and no workflow in this repository publishes, tags or creates a release.

**Publish nothing until every row of the [release checklist](release-checklist.md) is done, or what is open is accepted in [known issues](../known-issues.md) with your name and the date.**

Never put a token, a password or an account detail in the repository, in a workflow, in an issue or in a command that is saved.

## What you need

| Item                                                                                                                                   | Where it lives                                                                                     |
| -------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------- |
| A Marketplace publisher with the ID in `src/extension/package.json` (`publisher`)                                                      | Your account on the Visual Studio Marketplace                                                      |
| A way to upload: the Marketplace's publisher page in a browser, or a personal access token with only the **Marketplace: Manage** scope | A password manager. Create a token for this release, give it a short life and revoke it afterwards |
| Rights to create tags and releases on the repository                                                                                   | Your GitHub account                                                                                |

## Before the release

1. Merge the release branch into `main`.
2. Create the feedback labels: `npm run provision:github -- --dry-run`, read the plan, then run it without `--dry-run`.
3. In GitHub Actions, run **release-candidate** by hand with the commit on `main` as `revision`. All its jobs must pass.
4. Record the run in the checklist rows it settles, and close the known issues it settles.
5. Read [the register](../../specs/011-packaging-initial-release/evidence/open-items.md) and the known issues, sign the register, and accept or fix what is open.
6. Run `npm run release:check`. It must pass.

## Publish

1. Create or confirm the publisher: <https://marketplace.visualstudio.com/manage>. If the ID is not available, change `publisher` in `src/extension/package.json`, then start again from a new release candidate.
2. Download the package, its manifest and `SHA256SUMS` from the release-candidate run. Do not rebuild.
3. Check the file: `sha256sum -c SHA256SUMS`.
4. Publish that file, either by uploading it on the publisher page or with `npx @vscode/vsce publish --packagePath outboundlens-0.1.0.vsix` and the token given when asked. It is published with the **Preview** badge.
5. Tag the same commit `v0.1.0` and push the tag.
6. Create the GitHub release for the tag: attach the same package, its manifest, `SHA256SUMS` and the third-party list, and use the entry of `CHANGELOG.md` as its notes. Mark it as a pre-release.
7. Revoke the token.

## If something is wrong afterwards

Unpublish or deprecate the version on the publisher page, say why in the issue tracker, and release a new version. Never replace the file of a published version. A security problem is handled as `SECURITY.md` says.
