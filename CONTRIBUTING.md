# Contributing to OutboundLens

## How changes reach `main`

- Every change reaches `main` through a pull request. Direct pushes, force pushes and branch deletion are blocked by the `main-protection` ruleset.
- The rules bind everyone, including administrators and the owner. There is no bypass.
- No approving review is required. A pull request can merge once the three required checks pass: `ci-required`, `codeql-required` and `dependency-review`.
- If a required check is broken on `main` itself, fix it through a pull request that makes the check pass.

See [docs/repository-governance.md](docs/repository-governance.md) for the full policy.

## Test-first development

The project follows test-driven development (constitution Principle V):

1. Write a failing test that expresses the requirement.
2. Make it pass with the smallest change.
3. Refactor with the tests green.

Tests are never retried, skipped, quarantined or weakened to make a build pass. An intermittently failing test is a defect.

## Before opening a pull request

Run these from the repository root and make sure they pass:

```sh
npm run check
npm test
```

## Pull request evidence

Each pull request description should include (engineering standards §5):

- What changed and why, with links to the spec requirements it addresses.
- The tests added or changed, and evidence they failed before the change.
- The commands run locally and their results.
- Any new dependency, with its row in [docs/dependencies.md](docs/dependencies.md).
- Any security, privacy or architecture impact, and any approved exception.
- Screenshots for user-visible changes.

## Dependencies

Every new dependency (npm, NuGet or GitHub Action) must be vetted and recorded in [docs/dependencies.md](docs/dependencies.md) before it is adopted. A test fails the build if a dependency has no row.
