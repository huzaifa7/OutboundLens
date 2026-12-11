# Research: Dependency Classification, Identity and Grouping

Findings come from reading the delivered code. No new technology is needed.

## R1 — Where classification and grouping live

**Decision**: A `Dependencies/` folder in `OutboundLens.Analyzer.Attribution`, replacing `DependencyIdentity.cs`. `Relationships` keeps deciding *who* has a finding; the new code decides *which dependency* it is evidence of.

**Rationale**: Dependencies are already built there, and matching by setting name needs to know which application has each finding.

**Alternatives**: A separate library (another project, lock file and scope-guard entry for a few hundred lines; the architecture's "Identity and classification" box does not require one). Classifying in the Webview (it must not own analyzer facts).

## R2 — Classification and identity read masked output only

**Decision**: Both work from the fields a finding already sends: kind or literal type, masked value, status, pattern id and API.

**Rationale**: Nothing can leak into a category, product or identifier that is not already on screen (FR-016, FR-018). The masked connection string keeps its field names, which is all classification needs.

**Alternatives**: Classifying from raw values inside the two scanners (more places that touch secrets).

## R3 — One category per destination, decided after all findings

**Decision**: Two passes. First compute each finding's destination and its own category, which may be `other`. Then, per destination across the workspace: one specific category → every finding takes it; none → `other`; two or more → each keeps its own.

**Rationale**: FR-004 depends on all the evidence for a destination, so a category cannot be fixed one finding at a time. Doing it across the workspace keeps one dependency identical for every application.

## R4 — One normalised destination for all written forms

**Decision**: Rewrite `DestinationKey` to return protocol, host list, port and resource, whatever the form (rules: [classification-rules.md](contracts/classification-rules.md) §3). Protocols that a connection string never states (`postgres`, `mysql`, `sqlserver`, `mongodb`, `redis`, `amqp`, `kafka`, `sb`) are dropped; all others are kept.

**Rationale**: Today a connection string becomes `server\0port\0database` and a URI stays a URI, so the same database written both ways never groups. Normalisation must not depend on category, or R3 could not compare destinations.

**Consequences to document**: Two database products on the same server with the same database name, both on default ports, are one dependency with no product. A storage connection string that gives only an account name does not group with that account's endpoint URL.

**Alternatives**: Filling in default ports per product (connection strings often do not say the product).

## R5 — Whole setting names

**Decision**: `ValueResolver` names a configuration reference by its whole key path, and gives no name when it cannot establish it. It follows the receiver back to the root: `GetSection` and `GetRequiredSection` calls, chained or direct, and locals or `readonly` fields assigned exactly once from them (the same test it already uses to follow literal values).

No name is given when the receiver is declared `IConfigurationSection` and cannot be followed, or is a local or field that is assigned a section any other way.

**Rationale**: Today `section["Url"]`, where `section` holds `GetSection("Payments")`, is named `Url`, and a chain of two `GetSection` calls loses the first part. That would match code to the wrong setting, and it already groups unrelated `Url` settings together.

**Limitation**: A parameter or injected value declared `IConfiguration` is taken to be the root, though a caller could pass a section.

**XML**: `appSettings/K` is the setting `K`; `connectionStrings/N` is `ConnectionStrings:N`. JSON paths are used as they are.

**Alternatives**: Matching only direct reads from the root and skipping the rest (matches less, and leaves the wrong names on screen).

## R6 — Products

**Decision**: A fixed list of product ids, from the host suffix, the code pattern or API, and the scheme (rules §2). A cloud host refines an engine it is compatible with (Azure SQL Database over SQL Server); incompatible evidence gives no product.

## R7 — Identifiers

**Decision**: The first 16 bytes of SHA-256 over category plus normalised masked destination, or, for unresolved, category plus scope plus reference names. Findings with neither (a value masked whole, an unnamed reference) are identified by their **place**: folder, file and key path, or folder, file, class, member and pattern. All findings in one place are one dependency.

**Rationale**: Today a lone finding's identifier comes from the finding id, which includes line and column, so adding a line above it changes the identifier (against FR-017). The place does not move with lines, and nothing is counted.

**Trade-off**: Two such values in one place that really differ share a dependency. Both locations are listed.

**Alternatives**: Place plus an ordinal (adding one above renumbers the rest). Hashing the raw value (breaks FR-018).

Application identifiers already hash folder and project path and do not change.

## R8 — Source `groupKey`

**Decision**: Remove `GroupKey` and the `groupKey` field of source findings.

**Rationale**: Its only consumer is `DependencyIdentity`, and it keeps statuses apart, which FR-012 no longer allows. Both ends of the protocol ship together.

## R9 — Category colours

**Decision**: VS Code chart theme colours as a small swatch beside the category name: HTTP/API blue, Database purple, Messaging orange, Cache red, Storage green, Other/Unclassified grey.

**Rationale**: Theme variables follow light, dark and high-contrast themes without any colour values of our own, and Feature 5 can reuse them for graph nodes. Yellow was rejected as too close to orange. The name is always shown, so colour is never the only cue.
