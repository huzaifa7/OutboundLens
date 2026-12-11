# Feature Specification: Dependency Classification, Identity and Grouping (Feature 4)

**Feature Branch**: `005-dependency-classification`

**Created**: 2026-12-11

**Status**: Delivered 2026-12-11 (main at `a9f6570`; evidence in [`evidence/`](evidence/))

**Input**: User description: "Feature 4 — Dependency classification, identity and grouping" (OutboundLens Product Requirements, Notion: https://app.notion.com/p/Feature-4-Dependency-classification-identity-and-grouping-4308326088c28173a1b6f8932c1cdcb2)

**Goal**: As a senior software engineer, I want OutboundLens to classify, normalise and group discovered references into logical external dependencies, so that repeated references are understandable and represented consistently.

**Depends on**: Feature 0, Feature 1, Feature 2, Feature 3 (all delivered).

## Clarifications

### Session 2026-12-11

- Q: When code reads an address by a setting name and a settings file defines that setting, are they one dependency? → A: Yes, when the setting name matches exactly within the same application. The code location appears as evidence on the configured dependency, labelled "matched by setting name". If different settings files give different addresses, it appears under each.
- Q: When two addresses differ only in a hidden secret part, are they one dependency or two? → A: One, listing every location, with no flag.
- Q: Are a base address and longer addresses under it one dependency? → A: No. Every different path is its own dependency.
- Q: Is a web address HTTP/API when nothing shows the code calls it as an API? → A: Only if the code calls it or the setting name suggests an endpoint. Other links are Other/Unclassified.
- Q: What is the setting name when code reaches a setting through a section? → A: The whole key path, including the section names. Where the whole path cannot be established, the reference has no name.
- Q: How are values grouped when they cannot be told apart, such as two unreadable values or two unnamed references? → A: Those in the same place (same file and setting, or same file, class, method and kind of client) are one dependency, so its identifier does not change when lines move or another is added.
- Q: Is a configuration object passed into a method taken to be the whole configuration, although a caller could pass only a section? → A: Yes. The risk of a wrong match is accepted; matches are labelled so they can be checked.

## User Scenarios & Testing *(mandatory)*

### User Story 1 - See one entry per external system, with all its evidence (Priority: P1)

A developer whose application declares an address in configuration and also writes it in code sees one dependency, not two. It lists every declaration and every source reference, with the class and method where these are known. Different resources on the same server stay apart.

**Why this priority**: Today configuration findings and source references are listed separately, so one external system looks like several. This is the feature's core value, and the graph needs one node per dependency.

**Independent Test**: Scan a fixture that names the same destinations in configuration and in code, written in slightly different ways, alongside different resources on shared hosts. Confirm each logical dependency appears once with every location, and the different resources appear separately.

**Acceptance Scenarios**:

1. **Given** a configuration file and a source file name the same destination, **When** a scan runs, **Then** one dependency is listed, showing both the declaration and the source reference.
2. **Given** references differ only in the letter case of scheme or host, a default port, a trailing slash or credentials, **When** they are grouped, **Then** they are one dependency.
3. **Given** two references share a host but name different paths, databases, queues, topics or containers, **When** they are grouped, **Then** they are separate dependencies.
4. **Given** a source reference has a reliably established containing class and method, **When** it is grouped, **Then** its evidence still shows them.
5. **Given** the same dependency is used by two applications, **When** results are shown, **Then** it is one dependency associated with both, and each shows only its own evidence.
6. **Given** an application's code reads a setting by name and its settings file defines that setting, **When** a scan runs, **Then** the code location is listed on the configured dependency, labelled "matched by setting name", and not as a separate unresolved dependency.
7. **Given** code takes the `Payments` section and reads `Url` from it, **When** a scan runs, **Then** the setting is identified as `Payments:Url`, not `Url`.

---

### User Story 2 - Recognise what kind of dependency each one is (Priority: P1)

A developer sees every dependency labelled with one broad category (HTTP/API, Database, Messaging, Cache, Storage or Other/Unclassified), each with its own colour, plus the specific product (for example SQL Server or Azure Service Bus) where the evidence shows it.

**Why this priority**: Category is how a developer reads the dependency map at a glance. Configuration findings have no category today.

**Independent Test**: Scan a fixture with at least one dependency of every category, from both configuration and code, plus ambiguous ones. Confirm each has exactly the expected category and product, and the ambiguous ones are marked unclassified.

**Acceptance Scenarios**:

1. **Given** any discovered dependency, **When** classification runs, **Then** it has exactly one of the six categories.
2. **Given** the evidence identifies a specific product, **When** the dependency is shown, **Then** the product is shown as a detail beside the broad category, never as a category of its own.
3. **Given** the evidence does not establish a category, **When** the dependency is shown, **Then** it is explicitly marked Other/Unclassified and no category is guessed.
4. **Given** a dependency is shown with its category colour, **When** colour cannot be seen, **Then** the category is still readable as text.
5. **Given** a settings file holds a web address under `PaymentsUrl` and another under `TermsOfServiceLink`, and no code calls either, **When** classification runs, **Then** the first is HTTP/API and the second is Other/Unclassified.

---

### User Story 3 - Never expose secrets while combining evidence (Priority: P1)

A developer whose references carry passwords, tokens or signed query strings sees them grouped and labelled correctly while every sensitive part stays masked.

**Why this priority**: Constitution Principle III is non-negotiable. Grouping creates new names and identifiers, none of which may leak a secret.

**Independent Test**: Scan fixtures seeded with unique synthetic canary secrets in values that will be grouped together. Confirm no canary appears in any dependency name, detail, identifier, evidence, panel, log or diagnostic.

**Acceptance Scenarios**:

1. **Given** a dependency contains credentials, tokens, passwords or sensitive query parameters, **When** it is shown anywhere or logged, **Then** those parts are masked.
2. **Given** two references to the same destination use different credentials, **When** they are grouped, **Then** they are one dependency and neither credential appears.

---

### User Story 4 - Keep the same identity from one scan to the next (Priority: P2)

A developer who scans again after editing unrelated code finds the same dependencies under the same identities, so that later views can keep the developer's selection.

**Why this priority**: The graph and inspector (Features 5 and 6) depend on it, but the grouped list is useful without it.

**Independent Test**: Scan a fixture twice, then scan it again after moving lines, adding a second reference to an existing destination and adding an unrelated dependency. Confirm every existing identifier is unchanged.

**Acceptance Scenarios**:

1. **Given** an unchanged repository, **When** it is scanned repeatedly, **Then** the dependencies, their grouping, identifiers and order are identical.
2. **Given** a dependency's destination and category are unchanged, **When** its evidence moves, or gains or loses locations, **Then** its identifier is unchanged.
3. **Given** a dependency's destination changes, **When** the repository is scanned again, **Then** it has a different identifier.
4. **Given** a method uses a client whose destination cannot be told, **When** lines are added above it or a second such use is added to the method, **Then** there is still one dependency with the same identifier.

---

### Edge Cases

- The same host reached by `http` and by `https`, or on two different non-default ports → separate dependencies.
- Paths that differ only in letter case → separate dependencies.
- A base address (`https://api.example.com`) and a longer address under it (`…/v2/orders`) → separate dependencies.
- A database named by a connection string in one place and by a service address in another, with the same server, port and database → one dependency.
- A connection string that names a server but no database → separate from one that names a database on that server.
- Destinations that differ only in masked parts (two tokens in a path, two webhooks on one host) → grouped together; documented as a limitation.
- A value that is masked whole because it cannot be read confidently → grouped only with other such values in the same place (FR-013b); Other/Unclassified unless the code that uses it establishes a category.
- Two unnamed references in one method through the same kind of client, which may in fact point to different places → one dependency listing both locations.
- A section of settings passed into a method, so that its name cannot be established → the reference has no setting name and is not matched.
- Two sections that each hold a `Url` setting → different settings, never grouped or matched with each other.
- A destination with a variable part → grouped only with destinations that have the same literal parts and a variable part in the same place.
- Evidence that points to two different categories for the same destination → they are not guessed between (FR-004).
- A web address that is really a storage, messaging or other service on a recognised host → takes that service's category, not HTTP/API.
- A local address such as `localhost` → classified and grouped like any other, and still marked as local.
- A configuration declaration and a code reference for the same destination, one inferred and one confirmed → one dependency; each piece of evidence keeps its own status.
- The same destination in several environment files → one dependency; each declaration keeps its environment name.
- A setting read by code has different addresses in different environment files → the code location appears on each of those dependencies.
- A setting read by code is defined only in another application's settings file → not matched; the code reference stays unresolved.
- A setting read by code as one kind of dependency (for example a cache) whose declared value is clearly another (a database) → not matched; both are listed.
- One unclassified setting read by code both as a cache and as a database → neither read is matched.
- A setting declared only in a class library's configuration file → matched only for an application that includes that file.
- Configuration and code in one application refer to the same environment variable → one unresolved dependency; the same name in another application → a separate one.
- `localhost`, `127.0.0.1` and `::1` → separate dependencies.
- The same servers listed in a different order → separate dependencies.
- A storage connection string that gives only an account name, and that account's web address → separate dependencies.
- Two settings in one file whose names are both hidden and whose values cannot be read → the same place.

## Requirements *(mandatory)*

### Functional Requirements

**Running**

- **FR-001**: The existing scan action MUST also classify and group. No additional setup or action is required, and the existing progress, cancellation and partial-result behaviour applies. A scan cancelled or failed before grouping lists its findings ungrouped, as in Feature 3 (its FR-018).

**Classification**

- **FR-002**: Every dependency MUST have exactly one category: **HTTP/API**, **Database**, **Messaging**, **Cache**, **Storage** or **Other/Unclassified**.
- **FR-003**: A category MUST follow from evidence, taking the first of these that applies:
  1. code that uses the destination with a database, cache, messaging or storage client (the Feature 2 pattern catalogue);
  2. the kind of address: a database, cache or message-broker scheme; a database, cache, broker or storage connection string; a broker address; a storage endpoint or network share;
  3. a host name that belongs to a recognised cloud service, from a documented list;
  4. HTTP/API, for a destination used by a general web client, or a web address held in a setting or named value whose name matches the endpoint key pattern of Feature 1 (its FR-008).

  So a general web client calling a recognised storage host is Storage. Anything else is Other/Unclassified, including a web address that no code calls and whose name does not suggest an endpoint (for example `TermsOfServiceLink`), mail, file-transfer and directory addresses, and a connection string that does not show what it connects to. Apart from rule 4, a setting's name MUST NOT decide a category.
- **FR-004**: Evidence for a destination is gathered across the whole workspace. When it points to different categories, a specific category MUST win over Other/Unclassified. References that point to two different specific categories MUST stay separate dependencies, one per category; a reference to the same destination with no category of its own MUST then be left as a third, unclassified dependency.
- **FR-005**: Where the evidence identifies a specific product (for example SQL Server, PostgreSQL, Redis, RabbitMQ, Azure Service Bus or Azure Blob Storage), it MUST be recorded and shown as a detail. Where it does not, or the evidence names different products, no product is shown. A cloud service's version of a product (Azure SQL Database for SQL Server) does not differ from it; the cloud one is shown.
- **FR-006**: A dependency that is Other/Unclassified MUST be marked as unclassified in text.
- **FR-007**: Each category MUST have one fixed, documented colour that remains distinguishable in light, dark and high-contrast themes. Wherever the colour is used, the category name MUST also be shown.

**Normalisation and grouping**

- **FR-008**: A dependency's identity MUST be its category together with its normalised destination: scheme or protocol, host, port and resource (path, database, queue, topic, share, bucket or container).
- **FR-009**: Normalisation MUST ignore only the following:
  - letter case in scheme and host (including a server's instance name);
  - a port that is the default for the scheme written or, where none is written, one of the standard database, cache and broker ports (1433, 3306, 5432, 5672, 6379, 9092, 27017);
  - a plain database, cache or broker scheme that a connection string would not state (`postgres`, `postgresql`, `mysql`, `sqlserver`, `mongodb`, `redis`, `amqp`, `kafka`, `sb`), so that a service address matches a connection string. Secure and variant schemes such as `rediss`, `amqps` and `mongodb+srv` are kept;
  - a `tcp:` prefix on a server name;
  - in a connection string, the order of its fields, and every field other than those that give the server, port and database or entity name;
  - a trailing slash, credentials, query strings and fragments.

  Everything else is compared as written, including path segments and their encoding, resource names and their letter case, other ports, the order of a list of hosts and a trailing dot on a host. Destinations are compared after masking, so those that differ only in masked parts are one dependency, listing every location, with no flag.
- **FR-010**: Configuration findings and source references with the same identity MUST be one dependency, whatever form each was written in. This replaces the separation kept by Feature 2 (its FR-019) and Feature 3 (its FR-017).
- **FR-011**: References MUST NOT be grouped merely because they share a host name.
- **FR-012**: Confirmed and inferred references to the same destination MUST be one dependency, shown as confirmed if any of its evidence is confirmed. Each piece of evidence keeps its own status. Unresolved references MUST NOT be grouped with confirmed or inferred ones.
- **FR-013**: Unresolved references that have a name MUST be grouped only when they name the same configuration key or environment variable, within one application (or one project where there is no application), as in Feature 3 (its FR-017a). This now applies across configuration and source. An environment variable and a configuration key are different references even when their names are the same. FR-013a is the only exception to this and to FR-012. Unnamed references are grouped by FR-013b.
- **FR-013a**: A source reference that is unresolved because it reads a configuration setting MUST be matched to the declarations of that setting that are attributed to the same application. Setting names match only on the whole key path, ignoring letter case. The whole path includes every section the code reaches the setting through; It is established when the key and every section name are constants and each section is used directly or through a variable assigned only once; otherwise the reference MUST be treated as unnamed, never named by part of the path. In XML configuration, an application setting is named by its key, and a connection string `N` is named `ConnectionStrings:N`. A declaration whose own value is unresolved can be matched too. The reference is then evidence on every dependency those declarations belong to, labelled **matched by setting name**, and is not listed as a dependency of its own. It keeps its unresolved status and does not change the status of the dependency. Its category counts as evidence under FR-004. It is matched to a declaration only if the declaration has the same category, or has none and nothing else, including another reference to the same setting, gives its destination a different one. Each match counts toward the link limit of Feature 3 (its FR-010a), and a reference gets all its matches or none. With no match, or with no application, it stays unresolved. This replaces the rule in Feature 2 (its FR-012) against matching code to configuration findings.
- **FR-013b**: References that name no destination or setting that could tell them apart (a value masked whole, or a reference with any name missing) MUST be grouped only with others of the same status and category in the same place: the same file and setting key as shown, or the same file, class, method (where there are any) and entry of the Feature 2 pattern catalogue. Unresolved ones also stay within one application (or project); others are one dependency for every application that has them. Every location is listed. This replaces the rule in Feature 3 (its FR-017a) that each stands alone.

**Evidence**

- **FR-014**: A dependency MUST keep every declaration and source occurrence, each with everything recorded by Features 1 to 3: file, line, configuration key or evidencing API, containing class and method when reliably established, environment, status, whether it is local or Git-ignored, and how it is attributed to the application. Each MUST show whether it is a configuration declaration or a source reference, and whether it was matched by setting name.
- **FR-015**: Grouping MUST NOT lose a finding, change a finding's attribution or status, or associate an application with evidence it did not have before.

**Protecting sensitive values**

- **FR-016**: Credentials, tokens, passwords and sensitive query parameters MUST be masked in every dependency name, detail, destination, piece of evidence, diagnostic and log. The masking, logging and in-memory-only rules of Features 1 and 2 apply unchanged. Dependency names and product details MUST be built only from masked values.

**Stable identity**

- **FR-017**: Every dependency and application MUST have an identifier that is unique within a scan and the same in every scan while its identity is unchanged. It MUST NOT depend on line numbers, scan order, the number of evidence locations or where the repository is stored on the machine. Identity is the category with: the destination (FR-008); or the reference names and the application (FR-013); or the place (FR-013b). Other findings change an identifier only by changing the category (FR-004). Reordering the folders of a multi-folder workspace may change identifiers of applications and of dependencies tied to a folder.
- **FR-018**: An identifier MUST be computed only from text shown in the results, so that it neither contains nor helps anyone guess a masked value. Inputs that differ only in masked parts MUST give the same identifier.
- **FR-019**: Repeated scans of unchanged input MUST produce the same categories, products, groups, identifiers and order.

**Showing the results**

- **FR-020**: The existing panel MUST show each dependency once under each application that uses it (and under shared or unattributed, as in Feature 3), with its name, category, product where known, status, and that application's evidence. The name and value are the same under every application and come from the dependency's first evidence, configuration before source and then in file order; a reference matched by setting name never supplies them. Source evidence stays openable. It MUST remain usable by keyboard.

**Documentation and tests**

- **FR-021**: The classification rules, the recognised hosts and products, the normalisation and grouping rules, the category colours and the known limitations MUST be documented for users.
- **FR-022**: Automated tests MUST cover every category and classification rule, each normalisation rule and its counter-case, masking, identifier stability and repeated-scan determinism.

**Out of scope**

- **FR-023**: This feature MUST NOT include the graph or its legend (Feature 5), the inspector (Feature 6), search or category filters (Feature 7), saving results or automatic re-scanning (Feature 8), or user-defined categories or manual regrouping. Matching by setting name (FR-013a) does not work out which value wins at run time.

### Key Entities

- **Dependency**: One logical external system or resource; has an identifier, a category, an optional product, a normalised masked destination, a display name, a status and one or more pieces of evidence.
- **Category**: One of the six broad kinds; has a name and a colour.
- **Evidence**: One configuration declaration or source occurrence supporting a dependency; has a location, its own status and optional class and method.
- **Application**: As in Feature 3, now with a stable identifier.
- **Attribution**: The relationship from one application to one dependency, holding that application's share of the evidence.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: On the reference fixtures, 100% of dependencies have exactly one category, matching the one FR-003 and FR-004 give for that case, including every case those rules leave unclassified.
- **SC-002**: On the reference fixtures, 100% of references with the same identity under FR-008 to FR-013b are one dependency, and none with different identities are merged.
- **SC-003**: 100% of findings reported by a scan are retained as evidence of exactly one dependency per application they are attributed to (or one shared or unattributed dependency), except that a reference matched by setting name is evidence of every dependency it matches.
- **SC-004**: None of the planted canary secrets appears in any result, identifier, display, log or diagnostic.
- **SC-005**: Across 10 repeated scans, results and identifiers are identical; after the unrelated edits in User Story 4, 100% of existing identifiers are unchanged.
- **SC-006**: A developer can tell a dependency's category and see all the places that mention it in one action.
- **SC-007**: A repository with 100 projects and 2,000 C# files is still scanned in under 60 seconds on a typical developer laptop.

## Constitution Check

| Principle | How this feature complies |
|---|---|
| I — Product integrity | Produces applications, external dependencies and attribution only; class and method stay evidence (FR-014, FR-023). |
| II — Evidence-based analysis | Categories and products come from evidence, unknowns are marked, no evidence is lost (FR-003, FR-006, FR-015). |
| III — Local-first privacy and security | Local only; existing masking applies, including to names and identifiers (FR-016, FR-018). |
| IV — Architectural discipline | Classification and grouping are analysis, done outside the editor process; the panel only shows the results. |
| V — Test-first engineering | Required test coverage is stated (FR-022). |
| VI — Quality and operational excellence | Partial results, accessible category distinction and a performance target (FR-001, FR-007, SC-007). |
| VII — Specification and change governance | Scope is bounded to Feature 4; replaced earlier rules are named (FR-010, FR-023). |

No constitutional exceptions are requested.

## Assumptions

- The six categories are fixed and approved. The product requirements do not name the colours, so they are chosen during planning and documented.
- "Same logical dependency" means the same identity after normalisation. OutboundLens does not infer that two different host names are the same system.
- A base address and a longer address under it are different dependencies, even though one may be built from the other at run time.
- Comparison uses masked values, so destinations that differ only in masked parts cannot be told apart.
- Two database products on one server, with the same database name and standard ports, are one dependency with no product shown.
- OutboundLens does not work out that different spellings of a host, or a storage account name and its web address, are the same place.
- Values that cannot be told apart in one place are shown as one dependency even though they may differ.
- A configuration object passed into a method is taken to be the whole configuration unless the code declares it as a section.
- Moving or renaming the file, class or method that gives such a dependency its place changes its identifier.
- A match by setting name shows that the repository declares a value for the setting the code reads, not that this value is used at run time; environment variables or other sources may override it.
- Keeping a user's selection across refreshes is delivered by Features 5 and 6; this feature supplies the stable identifiers they need.
- An identifier changes when a dependency's category changes, for example when new evidence classifies a previously unclassified dependency.
- Results are held for the current session only and are not saved to disk.
