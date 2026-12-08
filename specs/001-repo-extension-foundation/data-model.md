# Data Model: Repository and Extension Foundation (Feature 0)

**Date**: 2026-12-08 | **Plan**: [plan.md](plan.md)

F0 has two groups of entities:

1. **Governance entities.** These are repository configuration, applied by the provisioning script and asserted by the verification script.
2. **Contract entities.** These are versioned records exchanged across process and trust boundaries.

F0 defines the domain records (§2.3) as schemas only. The analyzer returns none of them; Feature 1 is the first consumer. F0 has no persistent storage.

---

## 1. Governance entities

### 1.1 RemoteRepository

| Field | Type | Rule |
|---|---|---|
| owner | string | The authenticated `gh` user by default, or the `--owner` value. It must exist, and the user must be able to create repositories there. |
| name | string | Default `OutboundLens`. Must match `^[A-Za-z0-9._-]{1,100}$`. |
| visibility | `public` | Fixed (clarification). |
| defaultBranch | `main` | Fixed. |
| licence | `Apache-2.0` | A `LICENSE` file at the root. |
| securitySettings | SecuritySettings | See §1.3. |
| rulesets | BranchRuleset[] | Must contain exactly one `main-protection` ruleset. |

**Provisioning states and transitions.** The provisioning script moves the repository through these states. Each run starts from the state it detects, so re-runs are idempotent.

```text
NoRemote ──create+push──▶ Created ──settings──▶ Configured ──ruleset──▶ Governed
   │                         ▲                      ▲                     │
   │ (related: behind/level/ahead)                  │ (re-run)            │ verify:github passes
   └─────────────detect──────┘──────────────────────┘                     ▼
                                                                       Verified
Any state ──(unrelated remote | wrong origin | auth/owner mismatch)──▶ Aborted (no changes)
```

A remote counts as **related** when any of these is true; anything else is **unrelated** (spec FR-003):

- its `main` is empty;
- its `main` head commit exists locally and is an ancestor of, or equal to, local `main` (the remote is behind or level);
- `origin` already points to it, and after `git fetch origin main`, local `main` is an ancestor of `origin/main` (the remote is ahead, e.g. after merged PRs).

Diverged histories, where neither head is an ancestor of the other, are unrelated.

### 1.2 BranchRuleset (`main-protection`)

| Field | Value |
|---|---|
| target | `branch` with include `~DEFAULT_BRANCH` |
| enforcement | `active` |
| bypass_actors | `[]` (administrators and owner are bound; clarification Q2) |
| rules | `deletion`, `non_fast_forward`, `pull_request` (approvals = 0), `required_status_checks` (RequiredCheck[], strict = false), `code_scanning` (CodeQL, security ≥ high, alerts ≥ errors) |
| rule phasing | **Base** (all rules except `code_scanning`) is applied at provisioning. **Gated** (base plus `code_scanning`) is applied by `--enable-code-scanning-gate` once `main` has a completed CodeQL analysis (research R8). |

The full payload is in [contracts/repository-governance.md](contracts/repository-governance.md).

### 1.3 SecuritySettings

| Field | Value |
|---|---|
| vulnerabilityAlerts | enabled |
| automatedSecurityFixes | enabled |
| secretScanning | enabled |
| secretScanningPushProtection | enabled |
| privateVulnerabilityReporting | enabled |
| codeScanningDefaultSetup | `not-configured` (the advanced workflow is used instead) |

### 1.4 RequiredCheck

| name | Produced by | Rule |
|---|---|---|
| `ci-required` | `ci.yml` aggregator | Succeeds only if `lint` and every `build-test` matrix leg (ubuntu, windows) succeed |
| `codeql-required` | `codeql.yml` aggregator | Succeeds only if every language analysis succeeds |
| `dependency-review` | `dependency-review.yml` | Fails on a vulnerability of high severity or above, or on a disallowed licence |

The check names are stable, and `verify:github` asserts them.

### 1.5 Workflow

| Field | Rule |
|---|---|
| triggers | CI: `pull_request`→main, `push`→main and `workflow_dispatch`. CodeQL: the same plus a weekly schedule. Dependency Review: `pull_request`→main only. |
| permissions | Top-level `contents: read`. CodeQL adds `security-events: write` and `actions: read`. |
| actions | Pinned to a full SHA, with a version comment. |
| paths filters | Forbidden on workflows that produce a required check. |

---

## 2. Contract entities

All schemas live in `src/contracts/schemas/` (JSON Schema 2020-12) and follow these rules:

- **Identifiers.** Each schema's `$id` has the form `urn:outboundlens:schema:<name>:v1`. A URN is used so that no domain ownership is implied and nothing is ever fetched.
- **No extra fields.** Every object schema sets `additionalProperties: false`.
- **Paths.** Strings that hold paths must be workspace-relative POSIX paths. They may not be absolute, may not contain `..` segments, and must match `^(?!/)(?!.*(^|/)\.\.(/|$))[^\\\u0000]+$`.

### 2.1 Protocol envelopes

These are covered in [contracts/analyzer-protocol.md](contracts/analyzer-protocol.md) and [contracts/webview-messages.md](contracts/webview-messages.md).

| Entity | Key fields | Validation |
|---|---|---|
| AnalyzerRequest | `protocolVersion` (`^\d+\.\d+$`), `id` (UUID string), `method` (enum: `health`), `params` (object, empty for `health`) | Unknown method → error `method_not_found` |
| AnalyzerResponse | `protocolVersion`, `id` (UUID string **or `null`**), then exactly one of `result` or `error` | `id` equals the request `id`. It is `null` only when the request could not be parsed or its `id` could not be read (`parse_error` and some `invalid_request` cases), and only together with `error`. |
| AnalyzerError | `code` (enum: `parse_error`, `invalid_request`, `method_not_found`, `unsupported_protocol_version`, `internal_error`), `message` (≤ 500 characters, no repository content), `data?` | — |
| HealthResult | `status` (`ok`), `placeholder` (const `true`), `analyzerVersion` (semver), `supportedProtocolVersions` (string[]), `runtimeVersion` (string), `capabilities` (string[], empty in F0) | `placeholder: true` is mandatory in F0 |
| WebviewMessage | `protocolVersion`, `type` (allow-listed), `requestId?`, `payload` | One schema per `type`, using a discriminated union |

### 2.2 Diagnostic

Diagnostic is used in F0 by both the host and the analyzer.

| Field | Type | Rule |
|---|---|---|
| code | string | `^[a-z]+(\.[a-z_]+)+$` (e.g. `analyzer.runtime_not_found`) |
| severity | enum | `error`, `warning`, `info` |
| message | string | Actionable, ≤ 500 characters, contains no secrets |
| source | enum | `extension`, `analyzer`, `webview` |
| location? | SourceLocation | Optional |

F0 defines these diagnostic codes:

- `analyzer.runtime_not_found`
- `analyzer.start_failed`
- `analyzer.exit_nonzero`
- `analyzer.timeout`
- `analyzer.malformed_output`
- `analyzer.protocol_mismatch`
- `webview.message_rejected`
- `host.message_rejected`

### 2.3 Domain records

Domain records are schemas only in F0. They are covered in [contracts/domain-records.md](contracts/domain-records.md).

| Entity | Key fields | Relationships and rules |
|---|---|---|
| Application | `id` (stable string), `name`, `kind` (enum: `aspnetcore`, `azure-functions`, `worker`, `console`), `projectPath`, `classification` (enum: `confirmed`, `ambiguous`), `evidence` (SourceEvidence[], min 1) | The graph node type "deployable application". |
| ExternalDependency | `id`, `displayName`, `category` (Category), `provider?`, `identity` (normalised, masked), `evidence` (SourceEvidence[], min 1) | The graph node type "external dependency". `identity` never contains secrets. |
| Attribution | `applicationId?`, `dependencyId`, `status` (enum: `attributed`, `shared`, `unattributed`, `ambiguous`), `confidence` (Confidence), `evidence` (SourceEvidence[], min 1) | The only edge type, from Application to ExternalDependency. `applicationId` is required when `status = attributed`. |
| SourceEvidence | `kind` (enum: `configuration`, `source`, `project`), `location` (SourceLocation), `configKeyPath?`, `symbolOrPattern?`, `containingType?`, `containingMember?`, `maskedValue?`, `environmentVariableRef?` | `containingType` and `containingMember` are present only when reliably established. Evidence metadata only, never graph entities. |
| SourceLocation | `filePath` (workspace-relative), `line?` (≥1), `column?` (≥1), `endLine?`, `endColumn?` | — |
| Category | enum: `http-api`, `database`, `messaging`, `cache`, `storage`, `other` | Provider-specific names go in `provider`, not in `category`. |
| Confidence | enum: `confirmed`, `inferred`, `unresolved` | Principle II semantics. |

**Explicitly excluded from all contracts** (Principle I): class, method, project-reference and package nodes; call edges; caller chains; execution paths; runtime-reachability fields.

---

## 3. Fixture repositories

| Fixture | Contents | Purpose |
|---|---|---|
| `tests/fixtures/basic-webapi/` | A `Microsoft.NET.Sdk.Web` project, `Program.cs`, and `appsettings.json` plus `appsettings.Development.json` with a synthetic connection string containing `OUTBOUNDLENS_CANARY_SECRET_9f3c` and an `%ENV_VAR%`-style reference | A representative production application with configuration. It is also the canary for the no-secrets-in-logs check. |
| `tests/fixtures/worker-with-tests/` | A `Microsoft.NET.Sdk.Worker` project, a class library, and a test project (`IsTestProject=true`, no package references) | Supplies the excluded test project and a non-deployable library for Feature 1 exclusion rules. It is analysed only, never built: `Sdk.Worker` needs `Microsoft.Extensions.Hosting`, which the no-package-references rule forbids. |

Both fixtures follow these rules:

- They are SDK-only, with no package references.
- They are excluded from the solution, from CodeQL (`paths-ignore`), from Dependabot (`exclude-paths`), and from ESLint and Prettier ignore lists.
- They are isolated from the repository build through `tests/fixtures/Directory.Build.props` and `tests/fixtures/Directory.Packages.props`.
