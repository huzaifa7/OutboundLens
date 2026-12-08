# OutboundLens Engineering Standards

**Status:** Baseline for the initial C# MVP  
**Date:** 2026-12-08  
**Authority:** Subordinate to `constitution.md`

This document defines the operational practices that implement the OutboundLens Engineering Constitution. It contains procedures and verifiable engineering controls, not additional product principles. If it conflicts with the constitution, the constitution takes precedence.

## 1. Repository governance

The repository MUST be established and governed before Feature 1 begins.

- `main` MUST be the default branch and protected.
- Changes MUST be delivered through pull requests. Direct pushes, force pushes and branch deletion MUST be blocked for `main`.
- Required merge checks MUST include the main CI workflow, CodeQL analysis and Dependency Review.
- An external human approval count is optional; branch protection MUST NOT require an external approval by default. Administrator bypass policy MUST be explicit and documented.
- Required status-check names MUST be stable and documented. Branch protection MUST be revalidated whenever workflows or job names change.
- CodeQL MUST analyse pull requests targeting `main` and pushes to `main`.
- Dependabot alerts and security updates MUST be enabled. Version updates MUST cover GitHub Actions and package ecosystems actually present, including npm and NuGet where applicable.
- Dependency Review MUST run on pull requests targeting `main` and act as a pass/fail merge check.
- GitHub Actions MUST use least-privilege permissions. Third-party actions SHOULD be pinned to immutable commit SHAs. Secrets MUST NOT be exposed to untrusted pull-request code.
- Secret scanning MUST be enabled where available.

## 2. CI workflow policy

The main CI workflow MUST:

- Run automatically for pull requests targeting `main` and pushes to `main`, including merge commits.
- Support `workflow_dispatch` on `main` and feature branches.
- Not run automatically for ordinary feature-branch pushes when there is no pull request targeting `main`.
- Run formatting, linting, type checking, build and applicable unit, integration and extension tests.
- Produce stable status-check names used by branch protection.

CodeQL and Dependency Review MUST be implemented as separate, clearly identifiable security workflows/checks or equivalent independently required jobs. Their success MUST be required for merge.

## 3. Walking-skeleton requirements (F0)

F0 MUST deliver a complete, buildable repository foundation before F1. The exact directory names may be adjusted during F0 design, but each responsibility below MUST have an explicit, documented home.

```text
.github/
  workflows/
    ci.yml
    codeql.yml
    dependency-review.yml
  dependabot.yml
.specify/
  memory/
    constitution.md
specs/
docs/
scripts/
src/
  extension/          # TypeScript VS Code extension host
  webview/            # React + TypeScript UI
  contracts/          # Versioned shared protocol/schema definitions
  analyzer/           # .NET solution and Roslyn analyzer projects
    OutboundLens.Analyzer.sln
    src/
tests/
  extension-unit/
  extension-integration/
  webview-unit/
  analyzer-unit/
  analyzer-integration/
  extension-e2e/
  fixtures/
.editorconfig
.gitignore
README.md
package.json          # or documented workspace/package-manager equivalent
<package-lockfile>    # committed lockfile for selected package manager
```

The foundation MUST include:

- Root/package manifests and committed lockfiles for the selected package manager; .NET solution/project files and appropriate NuGet lock configuration.
- `.editorconfig`, `.gitignore`, formatting/lint/type-check configuration, test configuration and concise contributor/developer setup documentation.
- Distinct, runnable unit, integration and VS Code extension test harnesses for relevant components, with smoke tests proving each harness is wired into CI.
- A minimal runnable vertical slice across the extension host, React Webview and .NET analyzer process boundary.
- Validated host/Webview messaging and analyzer stdin/stdout protocol invocation.
- Build, launch, packaging/build outputs and automated test proof from a clean checkout.
- A placeholder analyzer health/capability response is sufficient; business dependency discovery is not part of F0.

F0 MUST prove clean checkout and restore; formatting/lint/type-check; TypeScript and .NET builds; unit and integration tests; VS Code Extension Development Host launch; Webview render and validated host/Webview exchange; analyzer process launch and validated protocol response; and local package/build artifact generation.

## 4. Test strategy

### 4.1 Unit tests

Cover, as applicable:

- Configuration parsing and external-value detection.
- Roslyn analysis patterns for HTTP/API, database, messaging, cache and storage.
- Source evidence (file/line, configuration key/path, source symbol/pattern and optional containing class/method).
- Explicit absence of caller chains, execution paths, trigger context and runtime claims.
- Executable application classification and ambiguous classification.
- Production/test/generated/vendor/build-output exclusions.
- Dependency identity, normalization, classification, grouping and stable identity.
- Application attribution, confidence and unresolved/shared status.
- Graph view-model construction.
- Protocol schema validation, sanitisation and message allow-lists.
- React components, inspector, filters and graph state.

### 4.2 Integration tests

Cover, as applicable:

- Application discovery and dependency attribution across representative repository layouts.
- Configuration-defined and hard-coded dependencies with evidence.
- Analyzer process invocation, protocol, cancellation and failure handling.
- Extension-host/analyzer communication.
- Extension-host/Webview message handling.
- VS Code source navigation to the correct file and line.
- End-to-end scans of fixture repositories.

### 4.3 Security tests

Cover:

- Malicious repository/configuration strings cannot inject executable markup or scripts.
- Invalid/unexpected Webview messages are rejected.
- Secrets and credentials are masked from UI and logs.
- Webview CSP and local-resource restrictions are verified.
- Path handling and workspace scanning cannot escape the intended workspace scope.

### 4.4 Visual, accessibility and performance checks

- Validate graph rendering in VS Code light, dark and high-contrast themes.
- Verify keyboard operation and focus management for core workflows.
- Verify category identity is not conveyed by colour alone.
- Validate empty, loading, partial, error and large-graph states.
- Record performance measurements against representative fixture repositories.

## 5. Pull-request quality gates

A pull request MUST NOT be raised until all applicable checks pass locally. CI MUST independently enforce required merge checks.

### Automated validation

- Relevant unit tests pass.
- Relevant integration tests pass.
- Extension/Webview integration tests pass for changes affecting lifecycle, host communication, graph interaction or source navigation.
- TypeScript type checking, .NET build, analyzer compilation, formatting, linting and packaging pass.
- Tests MUST NOT be skipped, quarantined or weakened merely to obtain a passing build. Temporary exceptions require documented rationale and approval in the PR.

### Dependencies and security

- New packages are checked for maintenance status, licence compatibility, security advisories and deprecation.
- Critical/high-risk vulnerabilities are resolved or block release. Other findings are triaged with severity, exposure and mitigation.
- An unavoidable vulnerability exception documents severity, exposure, mitigation, owner and review date and requires explicit approval.
- Deprecated existing packages require a documented remediation or exception and replacement plan; new deprecated/unsupported packages MUST NOT be introduced.
- Unnecessary dependencies SHOULD be avoided in favour of platform capabilities or already-approved libraries.

### PR evidence

Every PR MUST state:

- Feature/specification and acceptance criteria implemented.
- Tests added or changed and results.
- Build, lint, formatting and type-check results.
- Security/dependency scan results.
- Remaining limitations, risks and approved exceptions.
- Relevant screenshots or a short recording for user-visible graph/Webview changes.

## 6. Definition of done

A feature is complete only when:

- Approved requirements and acceptance criteria are implemented.
- TDD has been followed and automated tests cover the behaviour.
- Relevant unit, integration and extension tests pass.
- Build, formatting, linting and type checking pass.
- Security and dependency findings are resolved or have explicit approved exceptions.
- Security, privacy, accessibility and performance implications are addressed.
- Documentation, specifications and known limitations are updated to reflect accepted implementation discoveries.
- The feature is demonstrable in the VS Code Extension Development Host.
- The PR contains required validation evidence and passes all required CI/security merge checks.

## 7. Spec Kit execution and artifact maintenance

For each feature, the workflow MUST maintain traceability across the constitution, specification, plan, tasks, tests and implementation.

1. **Specify:** define user scenarios, functional/non-functional requirements, acceptance criteria and explicit exclusions.
2. **Constitution Check:** identify applicable principles and record compliance or a proposed exception.
3. **Plan:** document architecture/technical decisions, risks, dependencies and how the plan satisfies constitutional constraints.
4. **Tasks:** create small, ordered tasks with test-first sequencing and traceability to requirements/acceptance criteria.
5. **Implement:** follow TDD; update tests and implementation together.
6. **Analyze/converge:** use available Spec Kit analysis/convergence commands to identify inconsistencies and verify that delivered work aligns with approved artifacts. These checks supplement, not replace, tests and CI.
7. **Flow back accepted discoveries:** update the specification, plan, architecture reference and tests when implementation reveals an accepted change to behaviour, scope or design.
8. **Close:** retain the completed artifacts as the delivery record and record any deviations or limitations explicitly.

Completed specifications MUST NOT be silently altered to make an unapproved implementation appear compliant. Historical decisions and material changes should remain traceable.

## 8. Supporting references

- `constitution.md` — governing principles and amendment policy.
- `architecture.md` / OutboundLens Architecture — component architecture, technology choices, responsibilities, protocols, data flow and graph semantics.
- OutboundLens Product Requirements — approved feature backlog and acceptance criteria.