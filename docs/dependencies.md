# Dependency Vetting Register

Every direct dependency of OutboundLens (npm, NuGet and GitHub Actions) is vetted **before** it is adopted, as constitution Principle VI requires. Each row records why the dependency is needed and the checks made at review time.

`tests/scripts-unit/dependency-register.test.ts` enforces this register: it fails the build if a direct dependency in any `package.json`, a `PackageVersion` in `Directory.Packages.props`, or an action in `.github/workflows/*.yml` has no row here, or if a row has no licence.

**How to add a dependency**

1. Check that the need cannot reasonably be met by the platform or an existing dependency.
2. Check the licence is compatible with Apache-2.0 (see the allow-list in [repository-governance.md](repository-governance.md)).
3. Check maintenance (recent releases, active maintainers), deprecation status, and known advisories (`npm audit`, `dotnet list package --vulnerable`, GitHub advisories).
4. Add a row in the same pull request that adds the dependency.

Columns: **Package** · **Purpose and justification** · **Licence** · **Maintenance** (version reviewed, its release date, maintainer activity) · **Deprecated** · **Known advisories** · **Reviewed**.

## npm

| Package                     | Purpose and justification                                                                                                                                                                                                              | Licence    | Maintenance                                             | Deprecated | Known advisories | Reviewed   |
| --------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------- | ------------------------------------------------------- | ---------- | ---------------- | ---------- |
| `typescript`                | Language and type checker for all TypeScript code (architecture reference).                                                                                                                                                            | Apache-2.0 | 6.0.3, released 2026-04-16; Microsoft, active           | No         | None             | 2026-12-08 |
| `@types/node`               | Node.js type definitions for the scripts and tests.                                                                                                                                                                                    | MIT        | 24.19.4, released 2026-11-25; DefinitelyTyped, active   | No         | None             | 2026-12-08 |
| `eslint`                    | Linting with zero warnings allowed (FR-015a).                                                                                                                                                                                          | MIT        | 10.16.0, released 2026-11-27; OpenJS Foundation, active | No         | None             | 2026-12-08 |
| `typescript-eslint`         | Type-aware ESLint rules for TypeScript (research R15).                                                                                                                                                                                 | MIT        | 8.75.0, released 2026-12-07; active                     | No         | None             | 2026-12-08 |
| `prettier`                  | Formatting, checked in CI (FR-015).                                                                                                                                                                                                    | MIT        | 3.10.2, released 2026-12-03; active                     | No         | None             | 2026-12-08 |
| `vitest`                    | Test runner for the scripts-unit, extension-unit and webview-unit harnesses (research R15).                                                                                                                                            | MIT        | 5.1.2, released 2026-11-25; active                      | No         | None             | 2026-12-08 |
| `yaml`                      | Parses workflow and Dependabot YAML in the policy tests (T035, T036).                                                                                                                                                                  | ISC        | 2.9.1, released 2026-09-11; active                      | No         | None             | 2026-12-08 |
| `ajv`                       | Compiles the JSON Schema 2020-12 contracts into standalone validators at build time; runtime dependency of `@outboundlens/contracts` (research R2). `ajv-formats` is deliberately not used: UUID and semver are expressed as patterns. | MIT        | 8.20.0, released 2026-04-24; active                     | No         | None             | 2026-12-08 |
| `json-schema-to-typescript` | Generates the contract TypeScript types from the schemas at build time (research R2).                                                                                                                                                  | MIT        | 16.0.0, released 2026-08-28; active                     | No         | None             | 2026-12-08 |

## NuGet

| Package    | Purpose and justification                                                                                                                                                                                                      | Licence    | Maintenance                        | Deprecated | Known advisories | Reviewed   |
| ---------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ---------- | ---------------------------------- | ---------- | ---------------- | ---------- |
| `xunit.v3` | Test framework for the analyzer-unit and analyzer-integration projects (research R15), run on Microsoft.Testing.Platform so no separate VSTest adapter or Microsoft.NET.Test.Sdk is needed. Test projects only; never shipped. | Apache-2.0 | 4.0.4, released 2026-12-04; active | No         | None             | 2026-12-08 |

## GitHub Actions

Each action is pinned to a full commit SHA; the version column records the release that SHA belongs to.

| Package                            | Purpose and justification                                                             | Licence | Maintenance                                               | Deprecated | Known advisories | Reviewed   |
| ---------------------------------- | ------------------------------------------------------------------------------------- | ------- | --------------------------------------------------------- | ---------- | ---------------- | ---------- |
| `actions/checkout`                 | Checks out the repository in CI and CodeQL. Pinned with `persist-credentials: false`. | MIT     | v7.0.1 (`3d3c42e5`), released 2026-07-20; GitHub, active  | No         | None             | 2026-12-08 |
| `github/codeql-action`             | CodeQL `init` and `analyze` for code scanning (FR-009).                               | MIT     | v4.39.5 (`915412ff`), released 2026-11-24; GitHub, active | No         | None             | 2026-12-08 |
| `actions/dependency-review-action` | Blocks PRs adding high/critical vulnerabilities or disallowed licences (FR-011).      | MIT     | v5.0.1 (`bbc44d14`), released 2026-11-17; GitHub, active  | No         | None             | 2026-12-08 |
| `actions/setup-node`               | Installs Node.js from `.nvmrc` with npm caching in CI.                                | MIT     | v7.2.0 (`8fccf151`), released 2026-12-02; GitHub, active  | No         | None             | 2026-12-08 |
| `actions/setup-dotnet`             | Installs the .NET SDK from `global.json` in CI.                                       | MIT     | v6.1.0 (`0f4a354d`), released 2026-11-03; GitHub, active  | No         | None             | 2026-12-08 |
| `actions/upload-artifact`          | Uploads the built VSIX from each CI leg.                                              | MIT     | v7.0.2 (`cf430e03`), released 2026-10-07; GitHub, active  | No         | None             | 2026-12-08 |
