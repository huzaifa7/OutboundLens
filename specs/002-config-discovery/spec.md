# Feature Specification: Configuration Discovery (Feature 1)

**Feature Branch**: `002-config-discovery`

**Created**: 2026-12-09

**Status**: Implemented 2026-12-09, awaiting merge ([PR #15](https://github.com/huzaifa7/OutboundLens/pull/15); evidence in [`evidence/`](evidence/))

**Input**: User description: "Feature 1 — Configuration discovery" (OutboundLens Product Requirements, Notion: https://app.notion.com/p/Feature-1-Configuration-discovery-4308326088c2810d9591d96f5a6e61ac)

**Goal**: As a senior software engineer, I want OutboundLens to discover external sources declared in supported configuration files, so that application dependencies can be identified even when they are not hard-coded in source code.

**Depends on**: Feature 0 (delivered).

## Clarifications

### Session 2026-12-09

- Q: How are scan results surfaced before the graph and inspector exist? → A: A simple list in the existing OutboundLens panel.
- Q: What happens to loopback and local-machine addresses? → A: They are listed and clearly marked as local.
- Q: How much of a URL path is shown, given that some URLs carry a secret in the path? → A: The path is shown with token-like segments masked, and the whole path is masked when the key or host indicates a webhook.
- Q: Is a web address reported when its setting name does not suggest the application calls it? → A: Yes, every web address is reported, but those whose key does not match the endpoint key pattern are marked as inferred (lower confidence).
- Q: Are configuration files that Git ignores included in the scan? → A: Yes, and their findings are marked as coming from a Git-ignored file.

### Requirements-quality review 2026-12-09

Fixes from [checklists/security.md](checklists/security.md) (CHK001–CHK026) are folded into this spec. Changed or new requirements are tagged with the item they address.

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Find external dependencies declared in JSON settings (Priority: P1)

A developer opens a .NET repository and runs a scan. OutboundLens finds every `appsettings*.json` file in the workspace and lists each recognisable external value (web address, connection string, host and port, broker address, storage endpoint) as a candidate dependency, showing which file and which key declares it.

**Why this priority**: This is the smallest slice that delivers the feature's value: modern .NET applications declare most outbound endpoints in these files.

**Independent Test**: Scan a fixture repository whose JSON settings contain a known set of external values and ordinary local values. Confirm every external value is listed with its file, key path and line, and no local value is listed.

**Acceptance Scenarios**:

1. **Given** a repository contains `appsettings.json` and environment-specific variants in nested folders, **When** a scan is run, **Then** all of them are discovered, subject to the documented exclusions.
2. **Given** a settings file declares an external value inside nested sections or arrays, **When** the file is analysed, **Then** a candidate dependency is produced with the file path, full key path and line/column.
3. **Given** the same key has different values in `appsettings.json` and `appsettings.Production.json`, **When** the scan completes, **Then** each declaration is reported separately with its own file and environment name; neither overrides or hides the other.
4. **Given** a settings file contains local file paths, log levels, version numbers and other ordinary values, **When** the scan completes, **Then** none of them is presented as an external dependency.
5. **Given** a settings file points to a local-machine address such as `localhost`, **When** the scan completes, **Then** it is listed and clearly marked as local.
6. **Given** a web address sits under a key that does not match the endpoint key pattern (for example `TermsOfServiceLink`), **When** the scan completes, **Then** it is listed with the status inferred.

---

### User Story 2 - Never expose secrets (Priority: P1)

A developer scans a repository whose configuration contains passwords, access keys and tokens. The results identify the dependency (for example, the server and database) while every sensitive part is masked, everywhere the value could be seen.

**Why this priority**: Constitution Principle III is non-negotiable. Story 1 cannot ship without it.

**Independent Test**: Scan fixtures seeded with unique synthetic canary secrets in connection strings, URLs and key values. Confirm no canary appears in results, the panel, logs or diagnostics, while the non-sensitive parts remain readable.

**Acceptance Scenarios**:

1. **Given** a connection string contains a password or access key, **When** the candidate is displayed or logged, **Then** every part except those allowed by FR-017 is masked, including user names, and the server and resource names remain visible.
2. **Given** a URL contains user information, a query string or a token-like path segment, **When** the candidate is displayed or logged, **Then** those parts are masked.
3. **Given** a URL's key path or host name indicates a webhook, **When** the candidate is displayed or logged, **Then** its whole path is masked and the host remains visible.
   A URL such as `https://discord.com/api/webhooks/123/abc`, where only the path indicates a webhook, shows `/api/webhooks/***`.
4. **Given** a malformed file contains a secret near the error, **When** the diagnostic is reported, **Then** the diagnostic identifies the file and position without quoting file content.

---

### User Story 3 - Find dependencies in .NET XML configuration (Priority: P2)

A developer with a .NET Framework or mixed repository runs the same scan and also gets candidates from `web.config`, `app.config` and other recognised .NET XML configuration.

**Why this priority**: Extends coverage to older and mixed codebases. The JSON slice is already useful without it.

**Independent Test**: Scan a fixture containing `web.config`, `app.config`, a transform file, a recognised custom XML configuration file and unrelated XML files. Confirm candidates come only from the recognised ones.

**Acceptance Scenarios**:

1. **Given** a `web.config` or `app.config` declares connection strings, application settings or service client endpoints, **When** the scan runs, **Then** each external value produces a candidate with file, key path and line/column.
2. **Given** an XML file matches neither a recognised structure nor an external-endpoint key pattern, **When** the scan runs, **Then** it yields no candidates and no diagnostic.
3. **Given** a configuration file contains XML namespaces, schema references or assembly metadata that look like web addresses, **When** the scan runs, **Then** they are not reported as dependencies.

---

### User Story 4 - See what could not be resolved (Priority: P2)

A developer whose configuration uses placeholders, environment variables or secret-store references sees them listed as unresolved, so they know a dependency may exist but OutboundLens has not seen its value.

**Why this priority**: Without this, deployment-injected dependencies silently disappear and the result looks more complete than it is.

**Independent Test**: Scan fixtures containing each documented reference form, with matching environment variables set to canary values on the test machine. Confirm each is listed as unresolved and no canary value appears anywhere.

**Acceptance Scenarios**:

1. **Given** a value consists only of a placeholder, environment-variable reference or secret reference, and its key indicates an external endpoint, **When** it is analysed, **Then** it is reported as unresolved evidence with the reference name (where FR-012a allows it to be shown), and no endpoint or secret value is resolved or invented.
2. **Given** a value mixes literal text and references and the destination host is literal, **When** it is analysed, **Then** a candidate is produced for the literal host and the unresolved parts are marked.
3. **Given** a value mixes literal text and references and the destination host is a reference, **When** it is analysed, **Then** it is reported as unresolved and no host is guessed.

---

### User Story 5 - Get results even when some files are broken (Priority: P3)

A developer scans a large repository that includes a malformed settings file. The scan completes, reports which file could not be read and why, and still shows everything found elsewhere. The developer can follow progress and cancel.

**Why this priority**: Resilience matters on real repositories but builds on the discovery stories.

**Independent Test**: Scan a fixture with malformed, oversized and valid files. Confirm the valid results, one diagnostic per bad file, and a clear "partial results" state. Cancel a scan of a large fixture and confirm it stops.

**Acceptance Scenarios**:

1. **Given** a supported configuration file is malformed, **When** the scan processes it, **Then** a diagnostic is reported and analysis continues for the other files.
2. **Given** a scan is running, **When** the developer cancels it, **Then** it stops promptly and the result is clearly shown as cancelled.
3. **Given** a repository has no supported configuration files, **When** the scan completes, **Then** an empty state says that none were found.

---

### Edge Cases

- JSON with comments, trailing commas or a byte-order mark → parsed normally.
- Duplicate keys in one file → every occurrence is analysed and keeps its own position.
- Empty file → no candidates and no diagnostic.
- File that cannot be read (permissions, locked, unsupported encoding) → one diagnostic; the scan continues.
- XML that declares a document type or external entities → rejected with a diagnostic; nothing external is loaded.
- Extremely deep nesting or a file above the size limit → skipped with a diagnostic.
- Link or junction that leads outside the workspace → not followed.
- One value that holds several endpoints (broker list, replica list) → one candidate per endpoint, all pointing to the same key.
- Addresses the application listens on, or accepts requests from (bind URLs, allowed hosts, CORS origins) → not outbound dependencies and not reported.
- XML transform files that remove a setting → the removal yields no candidate.
- Git-ignored file such as a personal `appsettings.Local.json` → scanned and masked like any other, with its findings marked as Git-ignored.
- Multi-folder workspace → every folder is scanned and each result identifies its folder.

## Requirements *(mandatory)*

### Functional Requirements

**Running a scan**

- **FR-001**: Users MUST be able to start a scan of the open workspace from the editor.
- **FR-002**: A scan MUST show progress, MUST be cancellable, and MUST NOT block the editor while running.
- **FR-003**: When a scan ends, the existing OutboundLens panel MUST show a simple list of the candidate dependencies, unresolved references and diagnostics. Each entry shows its kind, status, safe label, masked value, file, key/path and line (diagnostics show severity, reason and location), and the list shows whether the scan was complete, partial, cancelled or failed.

**File selection**

- **FR-004**: The scan MUST search the workspace recursively for the following, matching names case-insensitively:
  - `appsettings.json` and `appsettings.<variant>.json`;
  - `web.config`, `app.config` and their transform variants (`web.<variant>.config`, `app.<variant>.config`);
  - other `.config` and `.xml` files, which are analysed only if they match FR-010.
- **FR-005**: The scan MUST exclude:
  - build output (`bin`, `obj`, `publish`, `artifacts`, `TestResults`);
  - dependency and vendor folders (`node_modules`, `packages`, `vendor`);
  - tool and source-control folders (`.git`, `.vs`, `.vscode`, `.idea`);
  - folders belonging to test projects;
  - generated files;
  - anything reached through a link that leads outside the workspace.
- **FR-005a**: Supported files that Git ignores MUST be scanned, subject to the exclusions in FR-005, and their findings MUST be marked, in text, as coming from a Git-ignored file. If the workspace is not a Git repository, or ignore status cannot be determined, files are scanned without the mark.
- **FR-006**: Files larger than 5 MB, or nested more than 64 levels deep, MUST be skipped with a diagnostic.
- **FR-006a**: A value longer than 8,192 characters MUST be treated as one that cannot be parsed (FR-017). A scan MUST stop after 10,000 findings, report a diagnostic and be marked partial. (CHK023)

**Recognising external values**

- **FR-007**: The following MUST be recognised as candidate dependencies:

  | Kind | Recognised when |
  |---|---|
  | Web address | An absolute HTTP, HTTPS, WS or WSS URL, under any key (status per FR-008a) |
  | Connection string | A key/value connection string naming a server, host, data source, network address or account endpoint; or a comma-separated cache string such as `cache:6379,password=…,ssl=true` |
  | Service URI | An absolute URI with a known service scheme (database, cache, message broker, file transfer, mail) |
  | Host and port | A `host:port` pair, or a bare host name, under a key that matches the endpoint key pattern |
  | Broker address | One or more broker or bootstrap-server addresses |
  | Storage endpoint | A storage account, bucket or blob endpoint, or a network share path |

- **FR-008**: The **endpoint key pattern** is a key whose last segment ends with one of: `Url`, `Uri`, `Endpoint`, `BaseAddress`, `Address`, `Host`, `HostName`, `Server`, `Broker`, `Brokers`, `BootstrapServers`, `ConnectionString` (case-insensitive). Any entry in a connection-strings section also matches.
- **FR-008a**: A web address whose key matches the endpoint key pattern MUST have the status **confirmed**. A web address under any other key MUST still be reported, with the status **inferred**. The list MUST show the status as text, not colour alone.
- **FR-009**: The following MUST NOT be reported: local file paths and local database files; relative URLs; schema, namespace and documentation addresses used as file metadata; inbound listening or allowed-origin addresses; and values that match none of FR-007.
- **FR-009a**: Loopback and local-machine addresses (for example `localhost`, `127.0.0.1`, `::1`, `(localdb)`) that otherwise match FR-007 MUST be listed and clearly marked as local, using text and not colour alone. This does not apply to inbound listening addresses, which FR-009 excludes.
- **FR-010**: An XML file other than those named in FR-004 is analysed only if it is a .NET `configuration` document containing application settings, connection strings or service client endpoints, or contains a named setting that matches the endpoint key pattern.

**Unresolved references**

- **FR-011**: Placeholders, environment-variable references and secret-store references MUST be recognised, including at least the forms `%NAME%`, `${NAME}`, `$(NAME)`, `#{NAME}#`, `{{NAME}}`, `__NAME__`, `<name>` and cloud key-vault references.
- **FR-012**: A value whose destination is a reference MUST be reported as unresolved evidence, with file, key path and reference, when the value or its key indicates an external endpoint. A value whose destination is literal MUST be reported as a candidate with any unresolved parts marked. Default values written inside a reference MUST be discarded. (CHK004)
- **FR-012a**: A reference name MUST be shown only if it is a plain identifier of at most 64 characters (letters, digits, `_`, `.`, `:`, `-`) with no unbroken run of 20 or more characters mixing letters and digits. The text inside `<…>` MUST never be shown, and no name is shown for a reference in a position that FR-017 masks. Otherwise the entry says only what type of reference it is. (CHK003)
- **FR-013**: The system MUST NOT read environment-variable values, resolve or retrieve secrets, follow references to other stores, or contact any discovered address.
- **FR-013a**: The only external program a scan may run is Git, and only to find which files are ignored (FR-005a). Settings in the repository MUST NOT be able to make it run any other program. Git reading its own settings and environment does not breach FR-013, because only file paths are taken from it. (CHK021, CHK022)

**Evidence**

- **FR-014**: Every candidate and unresolved reference MUST carry: workspace-relative file path, configuration key/path (masked per FR-017a), line and column where the format allows, the kind of value, the environment variant taken from the file name (if any), a status (confirmed, inferred or unresolved), whether the address is local, whether the file is Git-ignored, and the masked value.
- **FR-015**: Repeated scans of unchanged input MUST produce the same results in the same order.

**Protecting sensitive values**

- **FR-016**: Raw values MUST exist only in the analyzer's memory while it analyses them. Only masked values may be returned, displayed, logged or stored. Results MUST NOT be written to the panel's saved state or to any editor storage. (CHK020)
- **FR-016a**: Logs, including error output, crash traces and records of rejected messages, may contain only counts, timings, status and error codes, and locations in OutboundLens's own code. They MUST NOT contain values, workspace or file paths, key paths or parser error text. (CHK017–CHK019)
- **FR-017**: Values MUST be masked as follows. (CHK002, CHK005–CHK009, CHK012–CHK015)
  - **Connection strings**: every field is masked except server, host, data source, endpoint addresses, port, database, queue or topic name and storage account name. User names are masked. Account names stay visible because they already form part of the account's host name.
  - **URLs and service addresses**: user information, query string and fragment are masked. A path segment is masked if, after decoding, it has 20 or more characters mixing letters and digits, or 32 or more characters of any kind.
  - **Webhooks**: the whole path is masked when the key path or host name contains `webhook` or `hooks` (case-insensitive). When only a path segment does, everything after that segment is masked.
  - **Host names**: a part of a host name is masked if it has 32 or more characters mixing letters and digits.
  - **Credentials without a scheme**: anything before `@` is masked (for example `user:password@host`). These rules apply to every address in a list, a multi-host address or a connection-string field.
  - **Network shares**: the server and share name stay visible; the rest of the path is masked.
  - **Anything that cannot be parsed confidently** MUST be masked whole. This includes an unclosed quote, a connection-string part without `=` (other than the host entries at the start of a cache connection string), a repeated field name, an invalid address and a value over the FR-006a limit. Such a value is listed only if its key matches the endpoint key pattern, or it begins like an address or connection string (`scheme://`, `\\server`, or a server field name followed by `=`); otherwise it is not reported. The entry then shows the key name as its label, the kind "unknown", the status inferred and the value `***`.
- **FR-017a**: Key names and key paths MUST be masked wherever a part of them is a URL or looks like a token (as defined for path segments in FR-017). (CHK001)
- **FR-018**: Labels MUST be built only from these parts, after masking: host, port, database, queue or topic, share, and bucket or container name; or the key name where none is available. (CHK010, CHK011)

**Diagnostics and safety**

- **FR-019**: A malformed, unreadable, oversized or unsupported file MUST produce a diagnostic naming the file (and its workspace folder when there are several), the position where known and the reason, without quoting file content. The scan MUST continue.
- **FR-020**: A scan with any skipped or failed file MUST be marked as partial.
- **FR-021**: Configuration files MUST be treated as untrusted input: no external entities or document types are processed, and all repository-derived text is displayed as plain text.

**Documentation and tests**

- **FR-022**: The supported files, parsing rules, recognised patterns, exclusions and known limitations MUST be documented for users. The limitations MUST include what masking can miss, such as a short secret in an ordinary URL path or a database name that is itself sensitive. (CHK026)
- **FR-023**: Automated unit and integration tests MUST cover valid, malformed, nested, environment-specific, secret-placeholder, excluded and ordinary-local-value inputs.

**Out of scope**

- **FR-024**: This feature MUST NOT include source-code discovery (Feature 2), attribution to applications (Feature 3), categorising or grouping dependencies (Feature 4), the graph (Feature 5), the inspector or source navigation (Feature 6), or automatic re-scanning (Feature 8).

### Key Entities

- **Configuration file**: A supported file found in the workspace; has a relative path, format, environment variant, Git-ignored flag and outcome (analysed, skipped or failed).
- **Candidate dependency**: One external value found in configuration; has a kind, status (confirmed or inferred), safe label, masked value and evidence. It is not yet categorised, grouped or attributed.
- **Unresolved reference**: Configuration that points to a value OutboundLens does not have; has the reference type, reference name and evidence.
- **Evidence**: File, key/path, line/column and environment variant.
- **Diagnostic**: A problem met during the scan; has a severity, reason and location.
- **Scan result**: The candidates, unresolved references, diagnostics and completion state (complete, partial, cancelled or failed).

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: On the reference fixtures, 100% of seeded external values are reported with correct file and key path.
- **SC-002**: On the reference fixtures, none of the seeded ordinary local values is reported as a dependency.
- **SC-003**: None of the planted canary secrets appears in any result, display, log or diagnostic. Canaries are planted in values, key names, reference defaults, `<…>` placeholders, URL paths (including webhooks), user information, malformed files and environment variables. (CHK024)
- **SC-004**: 100% of seeded placeholder and reference forms are reported as unresolved, with no invented values.
- **SC-005**: A repository with malformed files still returns 100% of the results from its valid files.
- **SC-006**: A repository with 10,000 files, including 200 configuration files, is scanned in under 30 seconds on a typical developer laptop.
- **SC-007**: A cancelled scan stops within 2 seconds.
- **SC-008**: A developer can go from opening a repository to reading its configuration dependencies with one action and no setup.

## Constitution Check

| Principle | How this feature complies |
|---|---|
| I — Product integrity | Produces only external-dependency candidates with evidence; no code graph. Test, generated, build and vendor content is excluded (FR-005). |
| II — Evidence-based analysis | Every result has file and key evidence; unresolved values stay unresolved; no runtime claims; bad input yields partial results (FR-012, FR-014, FR-019). |
| III — Local-first privacy and security | Local only, no network contact, no environment or secret resolution, masking before anything leaves the analyzer (FR-013, FR-016–FR-018, FR-021). |
| IV — Architectural discipline | Scanning stays outside the editor process and panel, using the versioned contracts from Feature 0. |
| V — Test-first engineering | Required test coverage is stated (FR-023). |
| VI — Quality and operational excellence | Progress, cancellation, partial states, diagnostics and a measured performance target (FR-002, FR-020, SC-006). |
| VII — Specification and change governance | Scope is bounded to Feature 1 (FR-024). |

No constitutional exceptions are requested.

## Assumptions

- Each declaration is reported as found. The runtime merging of base and environment-specific settings is not simulated.
- A folder belongs to a test project if its project file identifies it as one. The exact rule is documented and shared with later features.
- A network share path counts as external storage; other file paths are local.
- The key patterns, size limit and token-masking rule above are initial defaults, not user-configurable in this feature.
- Results are held for the current session only and are not saved to disk.
- Other configuration formats (YAML, `.env`, `launchSettings.json`, infrastructure templates) are out of scope.
