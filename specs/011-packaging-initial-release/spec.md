# Feature Specification: Packaging, Documentation and Initial Release (Feature 10)

**Feature Branch**: `011-packaging-initial-release`

**Created**: 2026-12-12

**Status**: Draft

**Input**: User description: "Feature 10 — Packaging, documentation and initial release" (OutboundLens Product Requirements, Notion: https://app.notion.com/p/Feature-10-Packaging-documentation-and-initial-release-4308326088c281949d2cebba5fd1d86c)

**Goal**: As a senior software engineer, I want OutboundLens to be packaged reproducibly and documented clearly, so that early users can install the extension, understand its limitations and provide useful feedback.

**Depends on**: Features 0 to 9, all delivered and merged. The product works, is tested and has been hardened. This feature adds no analysis, graph or panel behaviour. It makes what exists installable, documented, repeatable and ready to release, and it records honestly what is not yet known.

## Clarifications

### Session 2026-12-12

- Q: For the first release, should the Marketplace listing be a normal release carrying the "Preview" badge, or go in the opt-in pre-release channel? → A: A normal release (version 0.1.0) with the "Preview" badge; no pre-release channel.
- Q: Where should early users send feedback and problem reports? → A: The repository's issue tracker, with issue forms for defects, limitations, requests and questions; security problems stay private as in SECURITY.md.

## User Scenarios & Testing *(mandatory)*

### User Story 1 - A user installs the release and it works (Priority: P1)

An early user receives the release package, installs it into a VS Code that has never had OutboundLens, opens a .NET repository and uses the product from the first command to opening a source file. Nothing about their machine has been prepared by the team. If something they need is missing, the product says so in plain words.

**Why this priority**: A package that does not install, or installs and then fails on a clean machine, makes everything else worthless. Developers' own machines hide missing files and missing settings, so the only proof is a clean install.

**Independent Test**: Install the package into a new, empty VS Code profile and exercise activation, a scan, the graph, the inspector and opening a source file, on the minimum supported VS Code and the current stable one. Repeat with the .NET runtime removed from the path and confirm the message.

**Acceptance Scenarios**:

1. **Given** a release package, **When** it is installed into a clean VS Code profile, **Then** installation completes without error and the product's commands appear.
2. **Given** the package is installed in a clean profile and a .NET repository is open, **When** the user runs the open command, scans, selects a node, opens the inspector and opens a piece of source evidence, **Then** every step works as it does in a development build.
3. **Given** the package is installed on a machine where the required .NET runtime cannot be found, **When** the user tries to scan, **Then** the product says what is missing and where to read how to fix it, and does not hang or show an empty graph.
4. **Given** the package, **When** its contents are listed, **Then** it holds only what the product needs to run, with no source, tests, source maps, secrets or machine paths.
5. **Given** the package is installed, **When** the user disables or uninstalls it, **Then** nothing is left running and no file is left in the repository.

---

### User Story 2 - The same source gives the same release (Priority: P1)

A maintainer builds the release package twice from the same revision, on separate machines or runs. The two packages are the same, byte for byte: the same files with the same contents. If they are not, the release is not trusted.

**Why this priority**: A release that cannot be rebuilt cannot be audited. If someone asks "is this package really built from that revision?", the answer must be checkable, not assumed.

**Independent Test**: Build the package twice from one revision in the automated build and compare the two. A difference fails the build and names the file that differs.

**Acceptance Scenarios**:

1. **Given** one source revision, **When** the release package is built twice, **Then** both contain the same files with identical contents, the two package files are byte-identical, and any difference fails the check and names the file.
2. **Given** the release is produced by the automated build, **When** it finishes, **Then** the package, a list of its contents with checksums and the revision it was built from are kept together as the release candidate.
3. **Given** the package version, **When** it is read from the package, the documentation, the changelog and the release checklist, **Then** it is the same everywhere and comes from one place.
4. **Given** a package that includes third-party code, **When** the release candidate is made, **Then** the list of that code and its licences is part of it.

---

### User Story 3 - The documentation tells the truth about what the product does (Priority: P1)

A user, before installing or after, reads what the product supports and what it does not: which repositories, which configuration files, what is left out, which patterns are found, how dependencies are grouped, and where its answers can be wrong. Every statement matches what the product actually does.

**Why this priority**: A product that shows which services an application talks to will be believed. If the documentation promises more than the analysis finds, people will trust a graph that is silent about something real. The limits are part of the product.

**Independent Test**: Take each documented claim (a supported file kind, an exclusion, a pattern, a category) and check it against the product with a fixture. Change a rule in the product without changing the documentation and confirm a check fails.

**Acceptance Scenarios**:

1. **Given** the published documentation, **When** a user looks for the supported repository types and configuration formats, **Then** each is listed, each can be shown to work on a fixture, and anything not listed is stated to be unsupported.
2. **Given** the documentation of exclusions, **When** a user compares it with a scan, **Then** test-only, generated, build-output and vendor content is left out exactly as described, and the documentation says how that can surprise them.
3. **Given** the documented dependency categories and detection patterns, **When** compared with the product, **Then** every category and pattern the product reports is described, and none is described that the product does not report.
4. **Given** the documented limitations, **When** a user reads them, **Then** they state plainly that the analysis is static: it shows what the repository declares or refers to, not what runs, and that ambiguous, shared and unresolved results are shown as such and not guessed.
5. **Given** a change to a rule, a category or a supported format with no change to the documentation, **When** the checks run, **Then** a check fails and names the page that is out of date.

---

### User Story 4 - A user can see what the product does before installing it (Priority: P2)

A person deciding whether to install reads the listing page. They see what the graph and the inspector look like, from a real repository, and can try the product on a sample repository that ships with the project.

**Why this priority**: Early users give feedback only if they get to a useful result in minutes. A sample that works and pictures that match the product get them there.

**Independent Test**: Follow the documented steps on the sample repository from a clean install and compare the result with the pictures. Check that no picture shows anything that is not in the sample.

**Acceptance Scenarios**:

1. **Given** the sample repository, **When** it is scanned, **Then** it produces a graph with three applications, dependencies of different kinds, one dependency that two applications use and one project needing review, with no warning or failure caused by the sample itself.
2. **Given** the listing page, **When** a user reads it, **Then** it shows the graph and the inspector in pictures or short animations made from the sample, with a text description of each for people who cannot see them.
3. **Given** the pictures, **When** compared with the product, **Then** they match the current look, and they hold no real company, person, address or secret.
4. **Given** a user who has never seen the product, **When** they follow the quick-start steps on the sample, **Then** they reach a graph and open the inspector without any step the page does not mention.

---

### User Story 5 - A user knows where their data goes and how to report a problem (Priority: P2)

A user, or the security team of their employer, asks what leaves the machine. The answer is on one page: nothing about the repository, its source or its secrets leaves the machine, and the product sends no usage data. Next to it is how to report a problem: what to attach, what never to attach, and where to send it.

**Why this priority**: Repositories hold infrastructure details. People will not run an extension over them without a clear and checked statement. Good reports also depend on knowing what is safe to share.

**Independent Test**: Install the package, scan the sample and the hostile fixture while watching network and file activity, and confirm nothing about the repository leaves. Read the report guide and follow it to make a report that contains no secret.

**Acceptance Scenarios**:

1. **Given** the installed product, **When** a scan, every view and every action are used while network and data flows are watched, **Then** no repository source, configuration value, path or secret is sent anywhere, and no network request is made by the product.
2. **Given** the privacy page, **When** it is read, **Then** it says what runs locally, what is stored and where, what is logged, that nothing is sent, and that no usage data is collected.
3. **Given** a user with a problem, **When** they follow the reporting guide, **Then** they know how to find the product's diagnostic output, what it contains, what to remove before sharing, and where to send it, for security problems privately and for others in public.
4. **Given** the diagnostic output of a scan of a repository holding a known secret, **When** it is read, **Then** the secret does not appear in it.

---

### User Story 6 - The maintainer can judge whether to release, and early users can give feedback (Priority: P2)

A maintainer about to release opens one checklist and one list of known issues. Both say what is true now: what has been checked, what has not, and what is accepted. Early users find a clear way to give feedback, and what they report is sorted into the next release.

**Why this priority**: The product has known gaps: no real screen-reader results, a guide not yet read by a newcomer, two platforms not verified. A release that hides them is a risk to users and to the team's credibility. The point of an early release is to learn.

**Independent Test**: Read the checklist and the known-issues list against the evidence of Features 0 to 9. Every gap recorded there appears in the list, and every item on the checklist is either done with a link to its evidence or open with a reason.

**Acceptance Scenarios**:

1. **Given** the release is being prepared, **When** the maintainer opens the release checklist, **Then** every item is either done with a link to its evidence or open with the reason and an owner, and none is ticked without evidence.
2. **Given** the known-issues list, **When** compared with the findings, exceptions and "not verified" lines of Features 0 to 9, **Then** each open one appears in plain language, including the screen-reader pass, the newcomer read of the guide and the platforms not verified.
3. **Given** an early user with feedback, **When** they look for where to send it, **Then** the documentation gives one place, says what helps (version, editor, theme, steps, sample if possible) and says what must not be included.
4. **Given** feedback has arrived, **When** the maintainer sorts it, **Then** each item is recorded as a defect, a limitation, a request or a question, and what is meant for the next release is kept in one list.
5. **Given** the release candidate, **When** it is complete, **Then** the work stops before publishing. Publishing to the Marketplace and creating the public release are separate actions for the maintainer, with the steps written down.

---

### Edge Cases

- A package built on a machine with a different path, user name, time zone or line-ending setting must still match (see User Story 2).
- The package is installed on top of an older development build of the product.
- The user has several workspace folders, or a folder with no .NET files; the product must say what it found and what it needs.
- The extension is installed where it cannot run (untrusted workspace, virtual or web workspace); the product and its listing must say it is not supported there, as already declared.
- The documented prerequisite is present but too old, or several runtimes are installed.
- A picture or sample holds text that looks like a secret; it must be an obvious fake that no secret scanner mistakes for real.
- The listing page is read on a narrow screen, with images off, or by a screen reader.
- The release package is the right size for the Marketplace and for a person on a slow link; it must not carry files only used for tests.
- A feature documented as supported is later changed by a rule; the documentation check must catch it.
- The same revision is built on two operating systems; they need not match each other, but each must match itself.
- Someone publishes the package without the checklist being complete.

## Requirements *(mandatory)*

### Functional Requirements

**Package**

- **FR-001**: A release package MUST be built from a clean checkout of a revision with one documented command, with no manual step and no file that is not in the repository.
- **FR-002**: The package MUST carry the information a Marketplace listing needs: name, display name, publisher, description, version, the Preview marker (FR-007), categories, keywords, icon, licence, links to the repository and to where issues are reported, the supported editor version, and a statement of where it cannot run.
- **FR-003**: The package MUST contain only what the product needs to run, and the existing check of its contents MUST remain and be extended to cover the new files (icon, changelog, licence, third-party notices). Source, tests, source maps, debugging-symbol files (such as PDB files), secrets and machine paths MUST NOT be in it. "Machine path" means a drive-letter or home-folder path, a user name of the build machine, or the folder the build ran in, found anywhere in the bytes of any file in the package. The "allowed list" is one named list in the package check: the extension code, the panel's files, the analyzer's files, the package information, the listing page, the icon, the changelog, the licence and the third-party notices; anything else fails the check. All of these MUST be present. The release manifest is kept beside the package, not inside it. The package MUST NOT be larger than 15 MB (it is about 12.6 MB at the start of this feature, mostly the code-analysis libraries the analyzer needs); going over fails the check and a larger package needs a recorded decision.
- **FR-004**: The package version MUST come from one place and appear identically in the package, the documentation (the listing page and the known-issues list), the changelog and the release checklist; a mismatch MUST fail a check.
- **FR-005**: The package MUST be reproducible: two builds of the same revision, made from two separate clean checkouts in different folders, MUST give the same files with identical contents **and a byte-identical package file**, and the automated build MUST compare the two and fail on any difference, naming the first entry that differs. The package's internal dates MUST come from the revision (its commit time), not from the clock. The two builds are compared on one operating system, whether on one machine or two. Builds on different operating systems need not match each other: a difference between them is not compared and is not a failure. Each operating system's builds must match themselves, and the release candidate is built on one operating system only.
- **FR-006**: The automated build MUST keep, together, the release package, the list of its contents with checksums, the list of third-party code and licences (the same list that the notices inside the package are made from), and the revision it was built from.
- **FR-007**: The first release MUST be a normal-channel release at version 0.1.0 that carries the Marketplace "Preview" badge (set in the package information) and says in its listing that it is an early release. It MUST NOT be published to the opt-in pre-release channel. The same rule holds for every later release below 1.0. A check MUST fail if the Preview marker is missing or the version is 1.0 or later; moving to 1.0 is a recorded decision that changes this requirement and the check together.

**Clean install**

- **FR-008**: The package MUST install into a clean VS Code profile on four combinations: VS Code 1.149 (the minimum) and the stable version that is current when the release candidate is built, each on Windows and on Linux. The exact version numbers used MUST be recorded in the evidence. The install MUST be proved by an automated check that uses the built package and not the development tree. Installing the package over an earlier install, including an older development build, MUST leave a working product.
- **FR-009**: In that clean install the core workflows MUST work, and the same automated check MUST exercise them: (1) activation, (2) a scan, (3) graph interaction: selecting a node, searching and filtering, (4) the inspector, and (5) opening source evidence.
- **FR-010**: When the .NET runtime the analyzer needs is missing or too old, the product MUST say that .NET 10 or later is needed, name the setting that points to a `dotnet` elsewhere (`outboundLens.dotnetPath`), and link to the requirements section of the listing page. It MUST NOT hang or show an empty result as if it were a finding. When several runtimes are installed and one is new enough, the product MUST work without reporting a problem; when only older ones are present it MUST treat the runtime as too old.
- **FR-011**: The product MUST NOT change the repository it scans, and disabling or uninstalling it MUST leave nothing running and no file in the repository. The clean-install check judges this after uninstall: no OutboundLens process remains and no file in the scanned repository differs. Disabling uses the editor's own mechanism and the product has no process that outlives the editor, so disabling is not checked separately.

**Documentation**

- **FR-012**: The documentation MUST list the supported repository types, the supported configuration formats and the supported source patterns, and state what is not supported. A repository type here means: a repository with C# projects (`.csproj`), and the kinds of project told apart in it (web application or API, worker service, Azure Functions app, desktop application, console application, library, tool, and needing review). Other languages and project formats are not supported.
- **FR-013**: The documentation MUST list what is excluded from analysis (test-only, generated, build-output and vendor content) and how a user can tell when something they expected is missing for that reason.
- **FR-014**: The documentation MUST describe every dependency category the product reports and the evidence each rests on, and MUST describe none that it does not report.
- **FR-015**: The documentation MUST state the known limits of the analysis: static evidence only, no statement about what runs or is reachable, ambiguous, shared and unresolved results shown as such, and the repository sizes that were measured. The measured sizes are those in the performance records in the evidence of Features 5 to 9, and each figure MUST link to the record it came from.
- **FR-016**: A check MUST compare the documented formats, exclusions, patterns, categories and project kinds with the ones the product defines, and MUST fail, naming the page, when they differ. The source of truth is the product's own definition of each: the configuration file names it reads, the folders, test projects and generated files it skips, the source patterns it recognises, the categories it can report and the kinds of project it tells apart. Prose about limits cannot be compared in this way; for it the check only requires that the statements and their links are present.
- **FR-017**: The documentation MUST include a privacy page: what runs locally, what is stored and where, what is logged, that no repository content or secret is transmitted, and that no usage data is collected. Each statement MUST link to the check, test or page that makes it true.
- **FR-018**: The documentation MUST say how to find the product's diagnostic output (the OutboundLens output channel, and the log files the editor writes it to), what it contains, what to remove before sharing it, and where to report a problem, with security problems reported privately. What counts as a secret is what the product's masking treats as one, and the guide MUST link to what masking can miss.
- **FR-019**: Every page MUST be readable without the pictures: each picture MUST have a text description that says which view it shows, what is selected and what the reader should notice, not only a title.
- **FR-030**: The detailed documentation pages are the source of each statement about the product. The page of supported and unsupported things, the listing page and the repository README summarise and link to them and MUST NOT claim more than they do. Every statement of the product's status MUST give the current release state.

**Sample and media**

- **FR-020**: A sample repository MUST ship with the project. It MUST scan without failure: no file that cannot be analysed and no warning caused by the sample. Separately, it MUST show every kind of result: three applications; at least one dependency in each of HTTP/API, database, messaging, cache and storage; at least one dependency that two applications use; and at least one project needing review. An automated test MUST check both. The sample MUST hold only invented names and obvious fake values.
- **FR-021**: The listing page and the documentation MUST include pictures or short animations of the graph and the inspector made from the sample with the current product, and quick-start steps that use the sample. The graph MUST be shown in a dark and a light theme; other views may be shown in the dark theme, and each description or caption names the theme. Pictures MUST be made only from the sample, and a person MUST look at each one for real names, paths, addresses and secrets before it is published and record that they did.
- **FR-022**: The pictures MUST be reproducible by a documented command or script, so they can be remade when the product changes. A check MUST fail when the sample no longer produces what the documentation says it does. A second check MUST fail when the panel's own look has changed since the pictures were made (the record kept with the pictures names the sample and the panel build they were made from), until the pictures are remade or the maintainer records, with a reason, that the change does not affect them.

**Release state**

- **FR-023**: A release checklist MUST list every condition for release, each done with a link to its evidence or open with a reason and owner. At least: package contents; reproducibility; clean install; core workflows in the clean install; missing-runtime message; documentation checks; network and data-flow inspection; diagnostic output free of secrets; security and dependency checks, with no critical or high finding open unless an exception records its risk, mitigation, owner and review date; third-party list; version consistency; known issues reviewed; sample and pictures; issue forms present; private vulnerability reporting switched on; repository public (the listing's pictures load from it); a Marketplace publisher with the name in the package exists and is the maintainer's; the publishing steps written.
- **FR-024**: A known-issues list MUST include every open finding, exception, "not verified" platform and "not yet done" item recorded by Features 0 to 9, in plain language, and the release candidate MUST NOT be called ready while the list and the evidence disagree. The items are found by reading the evidence of Features 0 to 9 once, and each item is written into a register that names the evidence file it came from and the known issue that carries it. The register MUST also list every evidence file that was read, so a file that was not read is visible. A check MUST fail when a register item is not carried by a known issue. The maintainer MUST sign the register as complete, with the date. A check cannot find an item nobody recorded, and the register and the known-issues list MUST say so. The list and the evidence disagree when a register item has no known issue, a checklist row marked done has no existing evidence, a listed evidence file is missing or the sign-off is absent. Only the maintainer may accept an open item into the release, recorded with their name and the date. The known-issues list MUST also say where the product cannot run (restricted mode, virtual workspaces and the web editor).
- **FR-025**: The documentation MUST name the repository's issue tracker as the one place for feedback and problem reports, with an issue form for each of defect, limitation, request and question, each with a label of its kind. Each form MUST ask for the product version, editor version, theme and steps (a question needs no steps), MUST say what never to include (source, secrets, internal addresses), and MUST point security problems to the private route in SECURITY.md, which MUST be switched on. A list for the next release MUST be kept by the maintainer: each entry has its kind (limitation or request), one statement, the version it was raised against and a link; an entry is added when the maintainer sorts a limitation or request that the current release will not address. Defects are tracked in the issue tracker.
- **FR-026**: The network and data flows of the installed product MUST be inspected by an automated check that fails if any repository source, configuration value, path or secret is sent anywhere, or if the product makes any network request. It MUST watch the panel's requests and the operating-system connections of the editor and every process it starts, including the analyzer, from before the first scan until after the last action, and MUST also check the product's code for networking. If it cannot observe one of these, it MUST fail and say which, not pass.
- **FR-027**: The work MUST stop at a release candidate. Publishing to the Marketplace and creating the public release MUST be separate steps for the maintainer, with the steps and the accounts and secrets they need described but never stored in the repository. Nothing here can stop a person who holds the publisher account from publishing early, so the publishing steps MUST begin by requiring a complete release checklist.

**Safety**

- **FR-028**: No security control from earlier features MAY be weakened to make a package, a check or a picture pass. A new runtime dependency MUST be justified and checked as the constitution requires.
- **FR-029**: This feature MUST NOT change what is analysed, what the graph shows or what the panel does, except for the messages and links needed by FR-010 and FR-018. Documentation, the listing page, package information (such as the icon, categories and keywords), build settings and access added only so a test can read a list are not changes of product behaviour.

### Key Entities *(include if feature involves data)*

- **Release candidate**: the package, its contents list with checksums, the third-party list and the revision, kept together and tied to one version.
- **Release checklist**: the conditions for release, each with its state, evidence link, reason and owner.
- **Open-items register**: what Features 0 to 9 recorded as open, each with the evidence file it came from and the known issue that carries it, signed complete by the maintainer.
- **Known-issues list**: the plain-language statement of what is open or not verified, with where it came from.
- **Documentation set**: the pages that say what the product supports, excludes, reports, limits, collects and how to report a problem, each tied to the checks that keep it true.
- **Sample repository**: an invented .NET repository that shows every kind of result the product gives.
- **Feedback item**: one report from an early user, sorted as defect, limitation, request or question, and assigned to a release.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: The release package installs into a clean VS Code profile with no error on 100% of the supported combinations (minimum and current stable VS Code, Windows and Linux).
- **SC-002**: In that clean install, 100% of the core workflows (activation, scan, graph interaction, inspector, opening source evidence) work, proved by an automated check on the built package.
- **SC-003**: Two builds of one revision, from two clean checkouts in different folders, have 0 differing files and a byte-identical package; any difference fails the build.
- **SC-004**: The documented formats, exclusions, patterns and categories match the product's own definitions in 100% of entries, and an intentional mismatch makes a check fail.
- **SC-005**: At least one person who has not used OutboundLens or read its documentation or code (not the maintainer) starts at the listing page with the package installed and reaches the graph and the inspector in under 10 minutes without asking anyone. If they take longer or get stuck, where they did is recorded, and the page is fixed or a known issue is added. Until the run is made, the item stays open.
- **SC-006**: In an inspection of the installed product over a scan, every view and every action: 0 requests and 0 non-local connections are observed, the code checks find no networking in the product, the scan still completes with the network removed where the platform allows that run, and the diagnostic output holds 0 occurrences of the planted test secret. The result states what the method cannot see.
- **SC-007**: With the required .NET runtime missing, 100% of attempts to scan show the message that names what is needed, and none hangs.
- **SC-008**: Every item in the signed open-items register (100%) appears in the known-issues list, and every item on the release checklist is either done with evidence or open with a reason and an owner (100%).
- **SC-009**: The package version is the same in all 4 places it appears, and a mismatch fails a check.
- **SC-010**: The package holds 0 files outside the allowed list, 0 debugging-symbol files, 0 machine paths and is no larger than 15 MB, and the contents list and third-party list are present in 100% of release candidates.
- **SC-011**: The work stops at a release candidate: 0 public releases or Marketplace publications are made by this feature.

## Out of Scope

- Publishing to the Marketplace, creating the public release or its tag, and the publisher account and its token (FR-027).
- Any feedback channel other than the issue tracker.
- Shipping a .NET runtime inside the package.
- Verifying macOS or VS Code for the Web.
- Any change to what is analysed, shown or done by the panel (FR-029).

## Constitution Check

| Principle | How this feature complies |
| --- | --- |
| I — Product integrity | No node, relationship or analysis changes (FR-029). The documentation states the narrow boundary of the product and does not widen it (FR-012 to FR-015). |
| II — Evidence-based analysis | The documentation says the analysis is static and that ambiguous and unresolved results are shown as such (FR-015), and is checked against the product (FR-016). |
| III — Local-first privacy and security | A privacy page and an automated inspection of the installed product prove nothing leaves the machine and no secret is logged (FR-017, FR-026, SC-006). No secret or account detail is stored in the repository (FR-027). |
| IV — Architectural discipline | The package keeps the extension, analyzer and panel separate; no boundary changes. |
| V — Test-first engineering | The reproducibility, clean-install, documentation and network checks are written to fail before the thing they check exists (FR-005, FR-008, FR-016, FR-026). |
| VI — Quality and operational excellence | Required checks stay required; third-party code and vulnerabilities are listed and checked; diagnostics are useful and free of secrets (FR-006, FR-018, FR-028). |
| VII — Specification and change governance | The release checklist and known-issues list are tied to the evidence of earlier features and are not allowed to conceal their gaps (FR-023, FR-024). Completed specifications are not rewritten. |

## Assumptions

- "Prepare Marketplace publication" means everything needed to publish is ready and checked; the act of publishing, the publisher account and its token are the maintainer's and are outside this feature (FR-027).
- The first release is an early release for early users: version 0.1.0 on the normal channel with the "Preview" badge, as decided in the clarification of 2026-12-12; the version stays below 1.0 and the listing says so.
- Supported environments are those of Feature 9: VS Code 1.149 (the minimum) and the current stable version on Windows and Linux. macOS and VS Code for the Web are not verified and are listed as such.
- The analyzer keeps needing the .NET runtime already documented (.NET 10 or later). The package does not carry a runtime of its own; the prerequisite is stated on the listing and checked at first use (FR-010). Shipping a runtime would change the size and the platform support and is a separate decision.
- "Reproducible" means the same files with identical contents and a byte-identical package file. The packaging tool in use supports this by taking its internal dates from a fixed time, which was shown to give identical packages on one machine (see research R1), so no extra tool is needed.
- The pictures are made from the sample with the real product in a real editor, using the harness from Feature 9. The themes are Default Dark Modern and Default Light Modern, as FR-021 sets out.
- Telemetry is not collected, so feedback comes only from what users send.
- The open items from Feature 9 (no real screen-reader results, the guide not yet read by a newcomer, macOS and the web editor not verified) stay open unless done before release; this feature lists them and does not close them. So do the other gaps that Feature 9's report records: the editor's own zoom to 200%, the contrast of the editor's chrome around the panel, other screen readers, and finding H-009.
- The issue tracker is the only feedback channel; no separate form, email address, chat or discussion board is set up by this feature.
