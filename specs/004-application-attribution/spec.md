# Feature Specification: Application Dependency Attribution (Feature 3)

**Feature Branch**: `004-application-attribution`

**Created**: 2026-12-10

**Status**: Delivered 2026-12-11 (main at `f03cbed`; evidence in [`evidence/`](evidence/))

**Input**: User description: "Feature 3 — Application dependency attribution" (OutboundLens Product Requirements, Notion: https://app.notion.com/p/Feature-3-Application-dependency-attribution-4308326088c281d6a3dbc4f43b2d435f)

**Goal**: As a senior software engineer, I want OutboundLens to identify executable .NET applications and attribute discovered dependencies to their owning applications, so that the graph reflects meaningful application-to-external-dependency relationships.

**Depends on**: Feature 0 (delivered), Feature 1 (delivered), Feature 2 (delivered).

## Clarifications

### Session 2026-12-10

- Q: When is a project reference enough to attribute a shared library's dependency to an application? → A: Always. Every application that references the library, directly or through other libraries, gets the dependency, marked as coming through that library.
- Q: Are the dependencies in a class library's own configuration file attributed to the applications that reference the library? → A: No. They are unattributed, saying they come from a library's configuration file, unless an application explicitly includes that file in its own project.
- Q: Are unresolved references that name the same setting in two applications one dependency? → A: No. Each application has its own unresolved dependency; references to the same setting within one application are still grouped.
- Q: Are runnable developer utilities such as benchmarks, build scripts and samples applications? → A: Not when the project references a known benchmarking or build-automation library; it is then a tooling project. Every other runnable project is an application, including samples.
- Q: Do the results organised by application replace the current lists of configuration findings and source references, or appear alongside them? → A: They replace them.
- Q: Are desktop (windowed) programs applications? → A: Yes, as a fifth application type, "desktop application".

## User Scenarios & Testing *(mandatory)*

### User Story 1 - See which applications the repository contains (Priority: P1)

A developer opens a .NET repository with several projects and runs a scan. OutboundLens lists the deployable applications it contains, with the type of each (web application or API, Azure Functions app, worker service, desktop application, console application) and the project facts that led to that conclusion. Class libraries, test projects and build tooling are not listed as applications.

**Why this priority**: Applications are one of the product's two node types. Nothing can be attributed until they are identified correctly.

**Independent Test**: Scan a fixture holding one project of each supported application type, plus class libraries, test projects and tooling projects. Confirm exactly the applications are listed, each with the expected type and reason.

**Acceptance Scenarios**:

1. **Given** a repository contains ASP.NET Core, Azure Functions, worker service, desktop and console projects, **When** a scan runs, **Then** each is listed as an application with its type.
2. **Given** a repository also contains class libraries, test projects and tooling projects, **When** a scan runs, **Then** none of them is listed as an application.
3. **Given** an application is listed, **When** the developer looks at it, **Then** the project file and the reason it was classified as an application are shown.

---

### User Story 2 - See what each application depends on (Priority: P1)

A developer reads the results by application: for each one, the external dependencies found in its own configuration and production code, with the evidence for each still openable.

**Why this priority**: This is the feature's core value: it turns a flat list of references into "this application depends on these things".

**Independent Test**: Scan a fixture with two applications that have their own configuration and code. Confirm each dependency appears under the right application and no other, with its file and line.

**Acceptance Scenarios**:

1. **Given** a dependency is found in an application's own configuration or production code, **When** attribution runs, **Then** it is listed under that application with its status and every evidence location.
2. **Given** the same destination is found in two applications, **When** results are shown, **Then** it is one dependency associated with both, and each association shows only that application's evidence.
3. **Given** a source evidence location is listed under an application, **When** the developer opens it, **Then** the editor shows that file and line.
4. **Given** an application has no dependencies, **When** results are shown, **Then** it is still listed and says none were found.

---

### User Story 3 - Handle dependencies in shared libraries honestly (Priority: P1)

A developer whose applications share class libraries sees dependencies found in those libraries attributed to the applications that consume them where the repository shows this reliably, and otherwise clearly labelled as shared or unattributed.

**Why this priority**: Real repositories keep clients and data access in shared libraries. Without this, most dependencies would be missing from applications, or wrongly assigned.

**Independent Test**: Scan a fixture with a library used by two of three applications, a library used through another library, and a library that nothing references. Confirm each dependency is associated with exactly the expected applications, or labelled as shared or unattributed.

**Acceptance Scenarios**:

1. **Given** two applications reference a library whose source code holds a dependency, **When** attribution runs, **Then** the dependency is associated with both, each showing that it comes through that library.
2. **Given** an application references a library only through another library, **When** attribution runs, **Then** the dependency is associated with that application too.
3. **Given** an application does not reference the library, directly or through other libraries, **When** attribution runs, **Then** the dependency is not associated with it.
4. **Given** a library with a dependency is referenced by no application, **When** attribution runs, **Then** the dependency is labelled shared or unattributed, with its evidence kept.

---

### User Story 4 - Review what could not be decided (Priority: P2)

A developer sees which projects OutboundLens could not classify and which dependencies it could not assign, each with the reason, so they can judge them.

**Why this priority**: The constitution forbids guessing; the undecided cases must be visible. It builds on stories 1 to 3.

**Independent Test**: Scan a fixture with conflicting project settings, an unreadable project file, two projects in one folder and files outside any project. Confirm each is listed as needing review or unattributed, with a reason, and none is silently assigned or dropped.

**Acceptance Scenarios**:

1. **Given** a project's settings do not determine whether it is an application, **When** a scan runs, **Then** it is listed as needing review, saying which setting could not be decided (for example "its output type depends on a condition"), and is neither shown as an application nor silently ignored.
2. **Given** a file's owner cannot be determined, **When** it holds a dependency, **Then** the dependency is listed as unattributed, saying why (for example "several projects share this folder" or "no project contains this file").
3. **Given** any finding from the scan, **When** results are shown, **Then** it can be found under an application, under shared, or under unattributed.
4. **Given** several projects use a library that no application can be shown to use, **When** results are shown, **Then** its dependencies are listed as shared, saying that no application references it.
5. **Given** a dependency is found in a tooling project that no application includes files from, **When** results are shown, **Then** it is listed as unattributed, saying it belongs to a tooling project and naming it.
6. **Given** a class library has a dependency in its configuration file and no application includes that file, **When** results are shown, **Then** it is listed as unattributed, saying it comes from a library's configuration file.
7. **Given** a library that no application references, and at most one other project does, **When** results are shown, **Then** its source dependencies are listed as unattributed, saying that nothing runnable references the library.
8. **Given** a scan reaches the limit on links between applications and findings, **When** results are shown, **Then** the findings beyond it are listed as unattributed, saying the limit was reached, and the scan is marked partial.

---

### Edge Cases

- A runnable sample project with no benchmarking or build-automation library → listed as an application.
- A repository with no application (only libraries) → dependencies are shown as shared or unattributed, with a message that no application was found.
- A repository with no project files → all findings are unattributed, and the scan still completes.
- Two or more projects in the same folder → none of them owns its files. A file belongs to each project that includes it by name or wildcard, and is unattributed if none does.
- A file linked into several projects → attributed to each application that includes it.
- Source shared between projects by a wildcard include → belongs to each project whose wildcard matches it.
- A folder holding a project in another language → its files are not given to a C# project higher up.
- A test project whose test packages are declared in a shared settings file → still a test project.
- A configuration file in a class library's folder → unattributed, even when applications reference the library, unless an application includes the file itself.
- A configuration file above all project folders (for example at the repository root) → unattributed.
- One application referencing another application → the referenced application's own dependencies are not passed to the referring one.
- Circular project references → attribution completes and each dependency is counted once.
- A reference to a project that is missing or outside the workspace → ignored for attribution, with a diagnostic.
- A project file that cannot be read → listed as needing review; the scan is marked partial and continues.
- Two applications with the same name in different folders → distinguishable by their paths.
- Multi-folder workspace → applications are identified per folder; an application is never given evidence from another folder unless a project reference or linked file connects them.
- A test project that references an application or library → creates no relationship.

## Requirements *(mandatory)*

### Functional Requirements

**Running attribution**

- **FR-001**: The existing scan action MUST also identify applications and attribute findings. No additional setup or action is required, and the existing progress, cancellation and partial-result behaviour applies.

**Classifying projects**

- **FR-002**: Every C# project file in the workspace MUST be given exactly one classification: application, class library, test project, tooling project or needs review. Classification MUST follow documented rules applied in a fixed order, and MUST record which rule decided it.
- **FR-003**: A project MUST be classified as a test project by the same rule as Features 1 and 2, before any other rule except that an unreadable project file needs review. Test projects MUST NOT appear as applications and MUST NOT create any relationship.
- **FR-003a**: The test-project rule MUST also count test packages that a project receives without a condition from the nearest shared build settings file or central package file, and the legacy test project type. This changes the rule for Features 1 and 2 as well, which MUST then skip those projects' files.
- **FR-004**: A project MUST be classified as a tooling project when it declares itself a compiler component (analyser or source generator), a packaged command-line tool, or a development-time orchestration host, or references a benchmarking or build-automation library from a documented list, matched by exact package name. Folder and project names MUST NOT make a project a tooling project.
- **FR-005**: Otherwise, a project MUST be classified as an application of one type, taking the first that matches:
  - **Azure Functions app**: it declares an Azure Functions version, references the Azure Functions SDK package, or references the Functions worker package and declares an executable output type;
  - **web application or API**: it uses the web or Blazor WebAssembly project SDK and is not declared as a library;
  - **worker service**: it uses the worker project SDK and is not declared as a library;
  - **desktop application**: it declares a windowed executable output type, or an executable output type together with a desktop user-interface framework (such as WPF, Windows Forms or .NET MAUI);
  - **console application**: it declares an executable output type.

  A desktop user-interface setting that depends on a condition is ignored, so such a project is a console application. Projects in the legacy format follow the same output-type rules.
- **FR-006**: A project that matches none of the above and declares library output, or declares no output type under the plain .NET SDK, the Razor SDK or no SDK, MUST be classified as a class library, unless FR-007 applies.
- **FR-007**: A project MUST be classified as needs review, with the reason, in exactly these cases. Apart from an unreadable project file, they do not apply to a test project or to a project that is already a tooling project:
  - its project file cannot be read;
  - its output type depends on a condition or variable;
  - a setting that would make it a tooling project depends on a condition or variable, and nothing else makes it one;
  - its Azure Functions version depends on a condition or variable, and nothing else makes it an Azure Functions app;
  - it uses a web or worker SDK but is declared as a library;
  - it is a legacy-format web project;
  - it declares no output type, and a file that is not read could set one: the project imports another file, or the nearest shared build targets file sets an output type;
  - no other rule matches it.
- **FR-008**: Properties and package references that a project inherits from the nearest shared build settings file, and packages that the nearest central package file adds to every project, MUST be taken into account where they are stated literally. Project references in shared files, and files that shared files import, are not read. Project files MUST be read as data: nothing is built, restored, evaluated or run.

**Assigning files to projects**

- **FR-009**: Each configuration file and production source file MUST belong to the project in its nearest containing folder that holds a project file of any .NET language, provided that folder holds exactly one and it is a C# project; the search MUST NOT continue higher. A file a project includes from elsewhere, by name or by wildcard, MUST also belong to that project. A file that a project removes from its build still belongs to it. A file with no determinable owner is unattributed.

**Attributing dependencies**

- **FR-010**: Every finding from configuration discovery and source discovery MUST end in exactly one of: attributed to one or more applications, shared, or unattributed. No finding may be lost. **Shared** means several projects use it but no application can be shown to. **Unattributed** means no owner can be determined. Every shared or unattributed finding MUST show one reason from the list in the [attribution rules](contracts/attribution-rules.md) (section 5), which is complete and gives their order of precedence.
- **FR-010a**: A scan MUST record at most 100,000 links between applications and findings. Findings are linked in the order the scan reports them, and each gets all its links or none: the first finding whose links do not all fit, and every finding after it that would be linked, MUST be shown as unattributed with that reason, with a diagnostic, and the scan marked partial.
- **FR-011**: A finding in a file that belongs to an application MUST be attributed to that application.
- **FR-012**: A finding in a source file that belongs to a class library MUST be attributed to the applications that consume the library by reliable evidence (FR-013), and to no others. With no such application it MUST be labelled **shared** if two or more projects other than test projects reference the library directly, and **unattributed** otherwise.
- **FR-012a**: A finding in a configuration file that belongs to a class library MUST NOT be attributed through a project reference. An application that includes that file in its own project gets the finding (FR-009), and it is then not also listed as unassigned; other applications that reference the library do not get it. With no such application it is **unattributed**, with the reason that it comes from a library's configuration file.
- **FR-013**: An application consumes a library by reliable evidence when its project declares a reference to the library, directly or through a chain made only of class libraries. This holds however many applications reference the library, and whether or not each uses the part holding the dependency; which parts are used MUST NOT be analysed. The following are not reliable evidence: a reference that only orders the build, one that supplies a compiler component, one that depends on a condition or variable, and using the library as a package or built binary. Every other project reference is.
- **FR-014**: Findings belonging to projects that need review, or to tooling projects, MUST be unattributed, naming the project, unless an application includes the file, in which case that application gets them. This covers a file that such a project only includes, when no project owns it and no class library includes it.
- **FR-015**: Each application-to-dependency relationship MUST keep every piece of evidence supporting it (file, line, configuration key or evidencing API, original status) and MUST state how it was established: found in the application's own files, in a file it includes, or through a named library. Where more than one applies, own files take precedence over included files, and included files over a library. How a relationship was established, together with the status of each piece of evidence, is its confidence; no separate score is given. A relationship through a library is weaker than one from the application's own or included files, and its "through" label shows this.
- **FR-016**: Attribution MUST NOT change a finding's discovery status or make an unresolved destination look resolved.

**Dependency identity**

- **FR-017**: Source references to the same destination (by the Feature 2 grouping rule) MUST be one dependency, associated separately with each relevant application. Configuration findings with the same kind of value, status and destination, under the same comparison rule, MUST likewise be one dependency. Combining a configuration dependency with a source dependency is left to Feature 4. A dependency takes its label from its first piece of evidence; each piece of evidence keeps its own tags and environment.
- **FR-017a**: An unresolved dependency MUST NOT be associated with more than one application. Unresolved references naming the same setting or environment variable are one dependency within an application and separate dependencies across applications, including when the same library code is attributed to several of them. This narrows the Feature 2 rule that grouped them across the whole workspace. Shared or unattributed unresolved references are grouped only within the same project. A finding that names several references is grouped only with findings naming all the same ones; one with an unnamed reference stands alone.

**Showing the results**

- **FR-018**: The panel MUST organise results by application, replacing the separate lists of configuration findings and source references. It shows, in order: each application with its name, type, project path, classification reason and dependencies; then shared dependencies, unattributed dependencies and projects needing review, each with its reason. While a scan is running, or when it was cancelled or failed before results were organised, the findings not yet organised are listed in their own section with the same details. Scan state and problems are shown as before. All of it MUST be usable by keyboard and MUST NOT rely on colour alone.
- **FR-018a**: Each dependency MUST still show whether its evidence is from configuration or source, and every detail the replaced lists showed.
- **FR-019**: Source evidence MUST remain openable as in Feature 2.
- **FR-020**: The product MUST describe a relationship as static evidence associating an application with a dependency. It MUST NOT state or imply that the application calls it at runtime.

**Boundaries and safety**

- **FR-021**: The attribution results MUST contain only applications, external dependencies and relationships from the former to the latter, plus the evidence and review items above. They MUST NOT contain class, method, call or project-to-project relationships, or infer callers, execution paths, triggers or execution frequency. A library may be named as the place evidence came from.
- **FR-022**: The masking, logging and in-memory-only rules of Features 1 and 2 MUST apply. Project names and paths MUST be treated as untrusted input and rendered safely.
- **FR-023**: Repeated scans of unchanged input MUST produce the same applications, dependencies, relationships and order.

**Documentation and tests**

- **FR-024**: The classification rules, attribution rules and known limitations MUST be documented for users.
- **FR-025**: Automated tests MUST verify single-application, multi-application, shared-library, ambiguous-ownership and excluded-test-project cases, including that undecided cases are explicitly marked.

**Out of scope**

- **FR-026**: This feature MUST NOT include merging or categorising dependencies across configuration and source (Feature 4), the graph (Feature 5), the inspector (Feature 6), letting users override a classification, or automatic re-scanning (Feature 8).

### Key Entities

- **Project**: A C# project file; has a name, relative path, classification and the rule that decided it.
- **Application**: A project classified as deployable; has a type.
- **Dependency**: An external system found in configuration or in source, identified by its destination together with its category (source) or its kind of value and status (configuration). When unresolved, it is identified by the reference name or location, together with its application, or its project if it has no application.
- **Attribution**: The relationship from one application to one dependency; has how it was established and the supporting evidence.
- **Evidence**: A configuration or source finding with its location and status.
- **Review item**: A project that could not be classified, or a dependency that is shared or unattributed, with the reason.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: On the reference fixtures and rule tests, which together include at least one case for every classification rule, every unassigned reason and every way of establishing a relationship, 100% of projects receive the expected classification, and no class library, test or tooling project is shown as an application. Cases that need a package reference, and the link limit of FR-010a, are verified by rule tests rather than the reference fixtures.
- **SC-002**: On the reference fixtures, 100% of seeded dependencies are attributed to exactly the expected applications, or labelled shared or unattributed as expected, with no false relationship.
- **SC-003**: 100% of findings reported by a scan appear under an application, shared or unattributed.
- **SC-004**: 100% of relationships can be traced to at least one evidence location.
- **SC-005**: A developer can see all dependencies of a chosen application in one action after the scan.
- **SC-006**: Results are identical across 10 repeated scans.
- **SC-007**: A repository with 100 projects and 2,000 C# files is still scanned in under 60 seconds on a typical developer laptop.

## Constitution Check

| Principle | How this feature complies |
|---|---|
| I — Product integrity | Produces only applications, external dependencies and attribution between them; ambiguity is surfaced, never guessed (FR-007, FR-010, FR-021). |
| II — Evidence-based analysis | Every relationship keeps its evidence and how it was established; no runtime claims (FR-015, FR-016, FR-020). |
| III — Local-first privacy and security | Local only, project files read as data, existing masking applies (FR-008, FR-022). |
| IV — Architectural discipline | Attribution is analysis, done outside the editor process; the panel only shows it. |
| V — Test-first engineering | Required test coverage is stated (FR-025). |
| VI — Quality and operational excellence | Partial results, keyboard use and a measured performance target (FR-001, FR-018, SC-007). |
| VII — Specification and change governance | Scope is bounded to Feature 3 (FR-026). |

No constitutional exceptions are requested.

## Assumptions

- Only C# projects are classified. Other project types are ignored.
- An application may be shown a dependency from a part of a shared library that it never uses. The "through" label makes this visible, and it is a documented limitation.
- The graph itself is Feature 5. This feature builds the data it will show and presents it as a list in the existing panel.
- Conditions and variables in project files are not evaluated, so some projects that a build would resolve are listed as needing review.
- A project is treated as deployable from what it declares. OutboundLens cannot know whether it is actually deployed.
- Users cannot correct a classification in this feature.
- No target is set for how many real projects end up needing review.
- A library used as a package or built binary is not connected to the applications that use it.
- A file a project removes from its build is still treated as that project's.
- An output type set in a file that a shared settings file imports is not seen, so such a project can be treated as a class library without being listed for review. This is a documented limitation.
- Results are held for the current session only and are not saved to disk.
