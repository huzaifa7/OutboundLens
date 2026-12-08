# OutboundLens Engineering Constitution

**Version:** 1.5.1  
**Status:** Approved baseline  
**Product:** OutboundLens — Visual Studio Code extension  
**Initial target:** .NET / C# repositories  
**Ratified:** 2026-12-08  
**Last amended:** 2026-12-08

This constitution defines the non-negotiable product, engineering and delivery principles for OutboundLens. It governs feature specifications, implementation plans, code and release decisions. Supporting documents provide the detailed architecture and engineering procedures; they MUST remain consistent with this constitution.

If a feature specification or implementation plan conflicts with this constitution, the conflict MUST be resolved explicitly before implementation. A lower-level document MUST NOT silently override a constitutional principle.

## Principle I — Product integrity

OutboundLens MUST remain a graph-first, application-centric visualisation of external dependencies.

- The graph MUST contain exactly two business node types: deployable applications and external dependencies.
- Graph edges MUST represent evidence-backed static attribution from an application to an external dependency.
- The graph MUST NOT model classes, methods, projects, packages, source references, call relationships or other internal code relationships.
- The inspector MAY expose source evidence, including file/line, configuration key/path and optional containing class/method where reliably established. This is evidence context, not a graph relationship.
- Initial analysis MUST focus on production .NET / C# application code and supported configuration. Test-only, generated, build-output and dependency/vendor content MUST be excluded according to documented, tested rules.
- Ambiguous application classification or dependency ownership MUST be surfaced as ambiguous, shared, unattributed or unresolved; the product MUST NOT guess.

**Rationale:** A deliberately narrow product boundary protects the application-to-external-dependency use case and prevents scope drift into a general code-graph tool.

## Principle II — Evidence-based analysis

Every discovered dependency and reported application-to-dependency relationship MUST be traceable to static source or configuration evidence.

- The analyzer MUST distinguish confirmed evidence, inference and unresolved findings using explicit confidence/status semantics.
- Static analysis MUST NOT claim that a dependency was used at runtime, that a network call occurred, or that a dependency is reachable at runtime.
- The product MUST NOT infer caller chains, execution paths, trigger context, execution frequency, runtime reachability or live network traffic.
- Source evidence MUST identify its origin and location where available; optional containing class/method metadata MUST only be included when reliably established.
- Malformed or unsupported inputs MUST produce actionable diagnostics and, where possible, partial results rather than terminating the entire repository scan.

**Rationale:** Users must be able to distinguish what the repository declares or references from what an application actually does at runtime.

## Principle III — Local-first privacy and security

Initial repository analysis MUST run locally, and repository information MUST remain under the user's control.

- Source code, configuration contents and dependency inventories MUST NOT be transmitted to external services by the initial product.
- The analyzer MUST NOT resolve secrets or read environment-variable values. Environment-variable references may be recorded as unresolved evidence only.
- Secrets, credentials and sensitive connection-string or URL components MUST be masked before display and MUST NOT be written to logs, telemetry, Webview state or persisted state.
- Repository-derived content MUST be treated as untrusted input and rendered safely.
- Webview content security policy, local resource restrictions, message allow-lists and runtime schema validation MUST protect trust boundaries.
- The extension MUST request only the capabilities and workspace access required for its documented functionality.
- Security controls MUST NOT be weakened to bypass implementation or testing problems.

**Rationale:** Repository configuration often contains sensitive infrastructure details. Local-first processing and defensive trust-boundary handling are foundational product requirements.

## Principle IV — Architectural discipline

The system MUST preserve clear boundaries between the VS Code extension host, analysis engine, shared contracts and Webview.

- Repository scanning and Roslyn analysis MUST run outside the VS Code extension host and Webview UI thread.
- The Webview MUST NOT scan repository files or become the authoritative source of analyzer facts.
- The analysis engine MUST NOT depend on VS Code APIs, React or UI framework types.
- Cross-process and host/Webview communication MUST use explicit, versioned contracts with runtime validation at trust boundaries.
- The graph view model MUST be derived from analysis results; it MUST NOT replace the authoritative analysis model.
- C# MUST be supported deeply first. Additional language adapters MUST be separately specified and MUST implement the shared analysis contract.
- Generalisation MUST be driven by a concrete approved second-language or product requirement, not speculative abstraction.
- Material technology or architecture changes MUST be recorded as explicit architecture decisions and reflected in the architecture reference.

**Rationale:** Clear boundaries enable independent testing, protect responsiveness and allow future language support without premature framework building.

## Principle V — Test-first engineering

Test-Driven Development (TDD) is mandatory for production features and defect fixes.

- The development cycle MUST be: write a failing test, implement the smallest change that passes, refactor while keeping tests green, and add regression/edge-case coverage.
- Production implementation MUST NOT be considered complete without corresponding automated tests.
- Defects MUST be reproduced by a regression test before or alongside the fix.
- Tests MUST verify observable behaviour, including negative paths, malformed inputs, unsupported constructs and relevant security boundaries.
- Tests MUST be deterministic and MUST NOT depend on live external services unless the test is explicitly designed as a controlled integration test.
- Mocks and fakes MUST be limited to genuine external boundaries; they MUST NOT replace meaningful tests of the system's own behaviour.
- Test fixtures MUST cover representative valid, invalid, ambiguous and excluded repository inputs.

**Rationale:** Test-first development gives coding agents and human contributors executable feedback and reduces the risk of plausible but incorrect implementations.

## Principle VI — Quality and operational excellence

Every change MUST be maintainable, secure, diagnosable, accessible and verifiable before it is merged.

- Formatting, linting, type checking, builds and applicable automated tests MUST pass locally and in required CI.
- Required CI and security checks MUST be enforced by repository branch protection; a passing local run alone is insufficient for merge.
- New dependencies MUST be justified, actively maintained, licence-compatible and checked for known vulnerabilities and deprecation before adoption.
- New compiler warnings MUST NOT be introduced unless a documented exception is approved.
- Vulnerabilities MUST be triaged according to severity, exposure and available remediation. Critical/high-risk findings MUST be resolved or blocked from release; any accepted exception MUST document risk, mitigation, owner and review date.
- The extension and analyzer MUST provide actionable diagnostics, progress/cancellation and clear partial/failure states.
- Core workflows MUST support keyboard use, focus management, accessible category distinctions and VS Code light, dark and high-contrast themes.
- Performance MUST be measured against representative fixture repositories; large-repository usability MUST not be assumed from small examples.
- Logs and diagnostics MUST be useful without exposing secrets or unnecessary repository content.

**Rationale:** Quality is a property of the delivery system, not an informal expectation placed on individual contributors.

## Principle VII — Specification and change governance

Spec Kit artifacts are the source of truth for planned behaviour and implementation intent.

- Every implementation increment MUST have a feature specification containing user scenarios, requirements, acceptance criteria, tasks and test expectations.
- Specifications and implementation plans MUST explicitly demonstrate compliance with applicable constitutional principles. Any exception MUST be identified, justified and approved before implementation.
- Foundation work MUST be completed before business-feature implementation. Feature 1 MUST NOT be used to finish or repair the engineering foundation.
- Features MUST be delivered in small, independently testable increments aligned with the approved product backlog and explicit dependencies.
- When implementation discovers an accepted change in scope, behaviour or architecture, the relevant specification, plan, architecture reference and tests MUST be reconciled before the feature is considered complete.
- Completed specifications MUST be retained as the delivery record; they MUST NOT be silently rewritten to conceal deviations from the approved scope.
- Acceptance criteria MUST be demonstrable and mapped to automated tests where practical.
- The definition of done in the engineering standards MUST be satisfied before a feature or pull request is considered complete.

**Rationale:** Durable, aligned specifications allow humans and coding agents to work from the same intent and make implementation drift visible.

## Governance

### Authority and compliance

This constitution is the highest-level OutboundLens engineering authority. Feature specifications, plans, tasks, code, tests and supporting engineering documents MUST comply with it. During specification and planning, a Constitution Check MUST identify applicable principles, explain how the proposed work satisfies them and record any requested exception. Reviewers MUST reject unresolved conflicts.

The repository MUST retain a copy at `.specify/memory/constitution.md`. The architecture and engineering-standards documents MUST be linked from the constitution and kept consistent with it.

### Amendment process

A constitutional amendment MUST include:

1. The principle or governance rule being changed.
2. The reason and expected consequences.
3. Impact on existing specifications, architecture, engineering standards, tests and implementation.
4. The required version increment.
5. Explicit approval before implementation relying on the amendment begins.

### Versioning

The constitution follows Semantic Versioning:

- **MAJOR:** removes, replaces or materially changes an existing principle or makes a previously compliant approach incompatible.
- **MINOR:** adds a new principle or materially expands an existing requirement without invalidating prior compliance.
- **PATCH:** clarifies wording, fixes ambiguity or corrects references without changing meaning.

Every amendment MUST update the version, ratification/amendment metadata and a concise change record. Related documents MUST be reviewed for consistency.

### Current supporting documents

- [OutboundLens Architecture](https://app.notion.com/p/4308326088c281ecbedceb5b13ffab4f) — component design, technology choices, responsibilities, protocols, analysis flow and graph semantics.
- [OutboundLens Engineering Standards](https://app.notion.com/p/4308326088c28110a920fa79a7f14aba) — repository governance, CI, testing strategy, dependency/security procedures and pull-request quality gates.
- OutboundLens Product Requirements — approved feature backlog, scope and acceptance criteria.

## Change record

| Version | Date | Change |
|---|---|---|
| 1.5.1 | 2026-12-08 | Corrected product naming and supporting-document references; no governing principles changed. |
| 1.5.0 | 2026-12-08 | Reorganised into seven governing principles; separated architecture and operational procedures; added formal governance, SemVer amendments and specification-drift policy; refined vulnerability and dependency rules. |