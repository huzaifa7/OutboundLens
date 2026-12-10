# Feature Specification: Production Source-Code Discovery (Feature 2)

**Feature Branch**: `003-source-code-discovery`

**Created**: 2026-12-10

**Status**: Delivered 2026-12-10 (main at `b04642a`; evidence in [`evidence/`](evidence/))

**Input**: User description: "Feature 2 — Production source-code discovery" (OutboundLens Product Requirements, Notion: https://app.notion.com/p/Feature-2-Production-source-code-discovery-4308326088c281739f39fad39a1a5617)

**Goal**: As a senior software engineer, I want OutboundLens to discover supported external dependency references in production C# code and retain precise source evidence, so that dependency findings can be traced back to the code that declares or configures them.

**Depends on**: Feature 0 (delivered), Feature 1 (delivered).

## Clarifications

### Session 2026-12-10

- Q: Is an address literal reported when it is not passed to any catalogued API? → A: Yes, as inferred, but only when the name it is assigned to looks like an endpoint (the Feature 1 endpoint key pattern).
- Q: Is an HTTP request call listed when its address is only a variable? → A: No. Request calls are listed only when the code states an absolute address; client setup is still listed as unresolved when its address is a variable.
- Q: Is a finding confirmed when the code names a known library but its package cannot be inspected? → A: Yes, when the library's namespace is named, the call has the expected shape, the destination is literal and the repository declares no type of that name. Installed packages make no difference.
- Q: Is a file skipped because its name ends in `Test.cs` or `Tests.cs`? → A: No. A file is skipped only if it is in a test project or test directory, or declares tests with a test framework.
- Q: Is a literal held in a `readonly` field followed to where a client uses it? → A: Yes, when the field is given the literal where it is declared and is not assigned anywhere else.

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Find external dependencies referenced in production code (Priority: P1)

A developer opens a .NET repository and runs a scan. Alongside the configuration findings, OutboundLens lists the places in production C# code where an HTTP/API, database, messaging, caching or storage dependency is declared or configured, showing the destination where the code states it, the file and line, and the class and method that contain it.

**Why this priority**: This is the feature's core value: dependencies written into code are invisible to configuration discovery.

**Independent Test**: Scan a fixture repository containing at least one use of every entry in the pattern catalogue, plus ordinary code. Confirm every seeded reference is listed with its category, file, line and containing class/method, and nothing else is listed.

**Acceptance Scenarios**:

1. **Given** production code constructs or configures a catalogued client with a literal destination, **When** a scan runs, **Then** a source reference is listed with its category, the API that evidences it, file, line/column and the destination.
2. **Given** the reference sits inside a method of a class, **When** it is listed, **Then** the containing class and method are shown.
3. **Given** the reference sits where no containing class or method can be established reliably (for example top-level statements), **When** it is listed, **Then** that metadata is omitted and nothing is guessed.
4. **Given** the destination is a constant, a `readonly` field set only where it is declared, or a local value assigned once from a literal, **When** it is analysed, **Then** the literal is reported with both where it is written and where the client uses it.
5. **Given** a client is set up with a destination from configuration, an environment variable, a parameter or any other value not stated in the code, **When** it is analysed, **Then** the reference is listed as unresolved and no destination is invented.
6. **Given** an address literal is assigned to a name such as `PaymentsUrl` and passed to no catalogued API, **When** it is analysed, **Then** it is listed with the status inferred.
7. **Given** a destination is built by interpolation or concatenation with a literal host, **When** it is analysed, **Then** the host is reported and the variable parts are marked unresolved. If the host itself is variable, the reference is unresolved.

---

### User Story 2 - Open the code behind a finding (Priority: P1)

A developer reading the results selects a source reference and the editor opens the file with the cursor on the exact line and column, so they can judge the finding for themselves.

**Why this priority**: Evidence that cannot be checked is of little use; traceability is the stated purpose of the feature.

**Independent Test**: After scanning a fixture, open every source finding using only the keyboard and confirm each lands on the recorded location.

**Acceptance Scenarios**:

1. **Given** a source reference is listed, **When** the developer opens its evidence, **Then** the editor shows the corresponding file at the recorded line and column.
2. **Given** a finding has several locations, **When** the developer expands it, **Then** each location is listed and can be opened individually.
3. **Given** the file has been deleted since the scan, **When** the developer opens its evidence, **Then** a clear message says the file is no longer available and suggests scanning again.

---

### User Story 3 - Trust that only production code is reported (Priority: P1)

A developer scans a repository with test projects, generated files and build output. None of them contributes a finding, and URL-like text in comments or unrelated strings is not presented as a dependency.

**Why this priority**: Noise from tests and generated code would make the results misleading, and the constitution requires their exclusion.

**Independent Test**: Scan a fixture that places catalogued patterns in every excluded location, and URL-like text in comments, XML documentation, log messages and exception messages. Confirm there are no findings from any of them.

**Acceptance Scenarios**:

1. **Given** a repository contains test projects, test directories or test source files, **When** source discovery runs, **Then** they contribute no findings and no evidence.
2. **Given** a repository contains generated code, build output or dependency/vendor directories, **When** source discovery runs, **Then** those locations are excluded.
3. **Given** a comment or documentation comment contains a URL or connection string, **When** the code is analysed, **Then** nothing is reported from it.
4. **Given** a string literal contains URL-like text but matches no supported rule (for example a help link in an exception message or a namespace identifier), **When** the code is analysed, **Then** it is not reported as a dependency reference.

---

### User Story 4 - See repeated references once, with every location (Priority: P2)

A developer whose code refers to the same destination in many places sees it as one grouped entry showing how many times it occurs, with every location preserved.

**Why this priority**: Keeps the list readable on real repositories, but the ungrouped list is already useful.

**Independent Test**: Scan a fixture that repeats the same destinations across files, with differing letter case in host names and differing credentials. Confirm the grouping, the counts and that every location is present, identically on repeated scans.

**Acceptance Scenarios**:

1. **Given** the same destination of the same category occurs more than once, **When** results are shown, **Then** it appears as one entry with every occurrence location retained.
2. **Given** two references differ in destination, category or status, **When** results are shown, **Then** they remain separate entries.
3. **Given** unchanged code, **When** it is scanned repeatedly, **Then** the groups, their order and the order of their locations are identical.

---

### User Story 5 - Never expose secrets found in code (Priority: P1)

A developer whose code contains hard-coded passwords, keys or tokens sees the dependency identified while every sensitive part is masked.

**Why this priority**: Constitution Principle III is non-negotiable. Story 1 cannot ship without it.

**Independent Test**: Scan fixtures with unique synthetic canary secrets in connection strings, URLs, interpolated strings, comments and malformed code. Confirm no canary appears in results, the panel, logs or diagnostics.

**Acceptance Scenarios**:

1. **Given** a literal destination contains a password, key, token, query string or user information, **When** it is shown or logged, **Then** those parts are masked by the same rules as configuration findings.
2. **Given** a secret is passed to a client as a separate argument (for example an access key or credential), **When** the finding is recorded, **Then** that argument is neither recorded nor shown.

---

### User Story 6 - Get results even when code is incomplete (Priority: P3)

A developer scans a repository whose packages have not been restored, or which contains a file with syntax errors. The scan completes, reports what it could not analyse fully, and still shows everything it could.

**Why this priority**: Resilience matters on real repositories but builds on the discovery stories.

**Independent Test**: Scan a fixture with no restored packages, one file with syntax errors, one oversized file and valid files. Confirm findings from the valid code, diagnostics for the problem files and a partial state. Cancel a scan of a large fixture and confirm it stops.

**Acceptance Scenarios**:

1. **Given** packages have not been restored, **When** code names a catalogued library's namespace and matches its pattern with a literal destination, **Then** the reference is reported as confirmed, as it would be with packages restored.
2. **Given** code matches a catalogued pattern by name and shape but does not name the library's namespace, **When** it is analysed, **Then** the reference is reported with the status inferred.
3. **Given** a source file has syntax errors, **When** it is analysed, **Then** a diagnostic is reported, recognisable references are still listed and the other files are unaffected.
4. **Given** a scan is running, **When** the developer cancels it, **Then** it stops promptly and the result is clearly shown as cancelled.

---

### Edge Cases

- Verbatim, raw, multiline and escaped string literals → the value is read as the program would see it, and the location points to where the literal starts.
- A call split across several lines → the location points to the destination argument, or to the call if there is none.
- A type in the repository that shares a name with a catalogued client (for example its own `SqlConnection`) → not reported when it can be established that it is not the catalogued type.
- Aliased or fully qualified type names, and target-typed construction → recognised.
- A value reassigned, or assigned on more than one branch → unresolved; no branch is chosen.
- Relative request paths (for example `GetAsync("/orders")`) → not reported on their own; the base address is the reference.
- A request call whose address is only a variable (for example `GetAsync(url)`) → not reported.
- Several endpoints in one value (broker list, replica list) → one reference per endpoint, sharing the location.
- Local database files and local file-system paths → not reported.
- Loopback and local-machine destinations → listed and marked as local.
- Code inside conditional compilation blocks that are not active → not analysed; documented as a limitation.
- A production file whose name ends in `Test.cs` but declares no tests (for example a health check) → analysed.
- A file linked into several projects, including a test project → analysed once if any production project includes it.
- A `.cs` file belonging to no project → analysed, unless an exclusion rule applies.
- Multi-folder workspace → every folder is scanned and each result identifies its folder.

## Requirements *(mandatory)*

### Functional Requirements

**Running a scan**

- **FR-001**: The existing scan action MUST cover both configuration discovery (Feature 1) and source discovery. No additional setup or action is required.
- **FR-002**: A scan MUST show progress, MUST be cancellable, and MUST NOT block the editor while running.
- **FR-003**: The existing OutboundLens panel MUST list source references so that they are distinguishable, in text, from configuration findings. Each entry shows its category, status, safe label, number of occurrences and, per occurrence, file, line, containing class/method (when known) and evidencing API.

**File selection and exclusions**

- **FR-004**: The scan MUST analyse C# source files (`.cs`) found recursively in the workspace.
- **FR-005**: The scan MUST exclude, matching names case-insensitively:
  - test projects, identified by the same documented rule as Feature 1 (except a file that a production project explicitly includes);
  - test directories: folders named `test` or `tests`, or whose name ends in `.Test`, `.Tests`, `.UnitTests` or `.IntegrationTests`;
  - test source files: files that declare tests using a recognised .NET test framework. A file name alone (such as `ConnectionTest.cs`) MUST NOT exclude a file;
  - generated code: names ending `.g.cs`, `.g.i.cs`, `.generated.cs` or `.designer.cs`, files with an auto-generated header, and types or members marked as generated code;
  - build output, dependency/vendor and tool folders, and links leading outside the workspace, as in Feature 1.
- **FR-006**: Files larger than 5 MB, or whose code is nested too deeply to analyse safely (more than 400 syntax levels), MUST be skipped with a diagnostic.

**Pattern catalogue**

- **FR-007**: Source discovery MUST recognise exactly the following initial catalogue. The exact types, members and namespaces of each entry are listed in the [source discovery rules](contracts/source-discovery-rules.md) (section 3), which are authoritative. Each entry MUST be documented and covered by at least one detecting and one non-detecting test.

  | Category | Recognised evidence |
  |---|---|
  | HTTP/API | `HttpClient` base address and request calls with an absolute address; typed or named client registration that sets a base address; `HttpRequestMessage`; `WebRequest.Create`; `RestClient` (RestSharp); `RestService.For` (Refit); `GrpcChannel.ForAddress`; `ClientWebSocket.ConnectAsync` |
  | Database | Connection construction for SQL Server, PostgreSQL, MySQL and Oracle; `MongoClient`; `CosmosClient`; Entity Framework provider setup for those databases |
  | Messaging | RabbitMQ `ConnectionFactory` host or address; `ServiceBusClient`; Event Hubs producer and consumer clients; Kafka producer, consumer and admin bootstrap servers; Amazon SQS client service address |
  | Caching | Redis `ConnectionMultiplexer.Connect` and distributed-cache registration |
  | Storage | Azure Blob, Queue and Table clients; Amazon S3 client service address |

- **FR-008**: A catalogued client setup (construction, configuration or registration) MUST be reported whether its destination is literal or not. A request call (an `HttpClient` request method, `HttpRequestMessage`, `WebRequest.Create` or `ClientWebSocket.ConnectAsync`) MUST be reported only when the code states an absolute address, as defined in FR-011, or at least its literal host. A client created with no destination at all (for example `new HttpClient()`) MUST NOT be reported. A setup whose destination is not literal MUST be reported only when the client is established to be the catalogued one (FR-013).
- **FR-009**: An address literal that is not passed to any catalogued API MUST be reported, with the status inferred, only when it is assigned to a constant, field, property, variable or parameter default whose name matches the endpoint key pattern of Feature 1 (its FR-008), and the literal is a recognised value under Feature 1 (its FR-007). Its category follows from the kind of address where that is unambiguous, and is otherwise shown as unknown. A literal that a catalogued API already uses (FR-011) MUST NOT be reported a second time.
- **FR-010**: The following MUST NOT be reported: anything in comments or documentation comments; string literals that match neither FR-007 nor FR-009; relative addresses; namespace and schema identifiers; local file paths and local database files; and addresses the application listens on or accepts requests from.

**Destinations and status**

- **FR-011**: A destination MUST be taken from a literal only when the code states it unambiguously: written at the point of use, held in a constant, held in a `readonly` field that is given the literal where it is declared and is not assigned anywhere else (including constructors), or held in a local value assigned exactly once from a literal. Values MUST NOT be traced through method calls, parameters or callers, or through other fields and properties. Such a use is unresolved, and a literal held in such a field or property is reported separately if FR-009 applies to it.
- **FR-012**: A destination taken from configuration, an environment variable or any other source is unresolved, and MUST be reported as such where FR-008 requires it to be reported. The configuration key or environment variable name MAY be shown (never the name of a variable in the code), subject to the Feature 1 rules for showing reference names. The system MUST NOT read the value, match it to configuration findings, or contact any address.
- **FR-013**: Each reference MUST have one status:
  - **confirmed**: the client or API is established to be the catalogued one, and its destination is literal. It is established when the library's namespace is named (by a fully qualified name, or a `using` in the file or one that applies project-wide), the call has the catalogued shape, and the repository declares no type of that name that the code could mean;
  - **inferred**: the match rests on name and shape alone because the library's namespace is not named, or the reference is a literal alone (FR-009);
  - **unresolved**: the destination, or its host, is not stated in the code.
  A destination with a literal host and variable parts elsewhere keeps the status confirmed or inferred. A literal destination that cannot be parsed confidently is inferred, with its value fully masked.
  Status MUST be shown as text, not colour alone. It MUST NOT depend on which packages are installed or restored on the machine.

**Evidence and navigation**

- **FR-014**: Every occurrence MUST record: workspace-relative file path, start line and column, literal type (web address, connection string, service address, host and port, broker address, storage endpoint, or none when unresolved), the evidencing API, containing class and method only when reliably established, whether the address is local, and whether the file is Git-ignored.
- **FR-015**: Users MUST be able to open any occurrence from the panel, by mouse or keyboard, and arrive at its line and column. Opening MUST only be possible for files inside the workspace that the scan reported.
- **FR-016**: The product MUST describe these findings as references found in source. It MUST NOT state or imply that the code runs, that a call is made, or show callers, execution paths, triggers or reachability.

**Grouping**

- **FR-017**: Occurrences with the same category, status and normalised destination MUST be grouped into one entry that retains every occurrence. Normalisation compares destinations after masking and ignores letter case in scheme and host, default ports, a trailing slash and credentials. Connection strings are the same destination when their server, port and database match. Destinations that differ only in masked parts are therefore grouped together; this MUST be documented. Grouping spans files and workspace folders. Unresolved references are grouped only when they name the same configuration key or environment variable.
- **FR-018**: Repeated scans of unchanged input MUST produce the same results, groups and order.
- **FR-019**: Source references MUST NOT be merged with configuration findings in this feature.

**Protecting sensitive values**

- **FR-020**: The masking, label, logging and in-memory-only rules of Feature 1 (its FR-016 to FR-018) MUST apply to all values, names and labels from source code.
- **FR-021**: Source text MUST NOT be returned as evidence: no code snippets and no arguments other than the destination. Interpolated or concatenated parts are shown only as unresolved markers.

**Diagnostics and safety**

- **FR-022**: The scan MUST NOT build, restore, run or load any code, build script or analyser from the repository, and MUST NOT access the network. It MUST produce results when packages have not been restored. The only external program it may run is Git, under the Feature 1 rule (its FR-013a). Source and project files MUST be treated as untrusted input: project files are read as data, never evaluated, and no external entities are loaded.
- **FR-023**: A file that cannot be read or fully parsed MUST produce a diagnostic naming the file and position without quoting its content. The scan MUST continue and be marked partial.
- **FR-024**: The Feature 1 limit of 10,000 findings applies to a scan as a whole, counting each source occurrence. Reaching it MUST produce a diagnostic and mark the scan partial.

**Documentation and tests**

- **FR-025**: The pattern catalogue, status meanings, exclusion rules and known limitations MUST be documented for users.
- **FR-026**: Automated tests MUST verify detection, evidence and exclusion for multiline code, escaped, verbatim, raw and interpolated strings, comments, test exclusions, generated files, unrestored packages and malformed code.

**Out of scope**

- **FR-027**: This feature MUST NOT include attribution to applications (Feature 3), categorising or grouping dependencies across sources (Feature 4), the graph (Feature 5), the inspector (Feature 6) or automatic re-scanning (Feature 8).

### Key Entities

- **Source file**: A C# file found in the workspace; has a relative path, Git-ignored flag and outcome (analysed, excluded, skipped or failed).
- **Catalogue pattern**: One supported way of declaring or configuring a dependency; has a category and the evidence it requires.
- **Source reference**: One grouped dependency reference; has a category, status, literal type, safe label, masked destination and one or more occurrences.
- **Occurrence**: One location of a reference; has file, line/column, evidencing API and optional containing class and method.
- **Diagnostic**: A problem met during the scan; has a severity, reason and location.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: On the reference fixtures, 100% of seeded supported references are reported with the correct category, file and line.
- **SC-002**: On the reference fixtures, zero findings come from test, generated, build-output or vendor content, comments, or unrelated string literals.
- **SC-003**: 100% of listed occurrences open at their recorded location.
- **SC-004**: 100% of seeded repeated references are grouped as expected with no location lost, identically across 10 repeated scans.
- **SC-005**: None of the planted canary secrets appears in any result, display, log or diagnostic. Canaries are planted in connection strings, URL user information, query strings and paths (including webhooks), literal and variable parts of interpolated strings, arguments other than the destination, configuration key names, class and method names, comments, malformed code and environment variables.
- **SC-006**: A repository with 2,000 C# files is scanned in under 60 seconds on a typical developer laptop.
- **SC-007**: A cancelled scan stops within 2 seconds.
- **SC-008**: A developer can go from a listed dependency to the code that declares it in one action.

## Constitution Check

| Principle | How this feature complies |
|---|---|
| I — Product integrity | Reports only external-dependency references; class and method are evidence context, not graph relationships. Test, generated, build and vendor content is excluded (FR-005). |
| II — Evidence-based analysis | Every reference has a source location and explicit status; no runtime claims; bad input yields partial results (FR-013, FR-014, FR-016, FR-023). |
| III — Local-first privacy and security | Local only, no repository code executed, no environment or secret resolution, masking before anything leaves the analyzer (FR-012, FR-020–FR-022). |
| IV — Architectural discipline | Analysis stays outside the editor process and panel; results and navigation requests cross boundaries through versioned, validated contracts (FR-015). |
| V — Test-first engineering | Required test coverage is stated (FR-007, FR-026). |
| VI — Quality and operational excellence | Progress, cancellation, partial states, keyboard use and a measured performance target (FR-002, FR-015, SC-006). |
| VII — Specification and change governance | Scope is bounded to Feature 2 (FR-027). |

No constitutional exceptions are requested.

## Assumptions

- The product requirements name Roslyn syntax and semantic analysis as the analysis method; how it is applied is decided in the implementation plan.
- Opening a source location from the list is part of this feature. The richer inspector, and navigation for configuration findings, remain with Feature 6.
- The pattern catalogue is fixed for this feature and not user-configurable. Other libraries, languages and categories (such as mail or file transfer) are added later.
- Exclusion rules are documented defaults. A test helper file that sits outside test projects and test directories and declares no tests is analysed; this is a documented limitation.
- Results are held for the current session only and are not saved to disk.
