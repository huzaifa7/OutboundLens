# Research: Application Dependency Attribution

All decisions rest on the existing code and the spec. No new package is needed.

## R1 — Where attribution runs

**Decision**: A new analyzer library, `OutboundLens.Analyzer.Attribution`, run by `scanWorkspace` after both scans. It reads project files, classifies them, decides who owns each finding and emits the result.

**Rationale**: The architecture reference puts attribution in the analyzer, and Principle IV forbids the Webview deriving analysis facts. A separate library keeps classification testable without Roslyn.

**Alternatives**: In `Source` (would tie configuration attribution to Roslyn); in the extension host (puts analysis outside the analyzer).

## R2 — Reading project files

**Decision**: Read `*.csproj` and the nearest `Directory.Build.props`, `Directory.Packages.props` and `Directory.Build.targets` ([rules](contracts/attribution-rules.md) §1) as XML, never evaluated, with DTDs prohibited and the existing 5 MB limit. Move the XML loading and literal-path resolution that `Source/Projects/ProjectReader.cs` already has into `Configuration/Files`, and use it from both. `ProjectReader` keeps its own model, which serves compilation.

**Rationale**: Same safety rules as Feature 2 with one implementation. Attribution needs different facts (SDK, output type, packages, conditions) and different ownership rules (a folder with two projects owns nothing), so sharing the model would couple two rules that must differ.

**Alternatives**: MSBuild evaluation (runs repository logic; forbidden by FR-008).

## R3 — Conditions and variables

**Decision**: A property or item is *uncertain* if it, or its group, has a `Condition`, or its value contains `$(`. An uncertain output type or tool setting makes the project need review, as does an uncertain Azure Functions version with no other Functions signal. An uncertain project reference is not evidence. An uncertain desktop-framework setting, or an uncertain package in a shared file, is ignored.

**Rationale**: FR-007 and FR-013. Guessing a branch would be inference the constitution forbids.

## R4 — Matching findings to files

**Decision**: Attribution works from the findings already produced, using each finding's workspace folder and file path. Ownership is computed on absolute paths, so a project can include a file from another workspace folder. Nothing is re-parsed.

**Rationale**: Every finding already has an id that includes its folder, path and position, so relationships can refer to evidence by id instead of copying it.

**Alternatives**: Adding owner fields to each finding record (a library finding has many owners, and unresolved findings need a different dependency per application).

## R5 — Dependency identity

**Decision**: Move `GroupKey`'s destination normalisation to `Configuration/Masking` and apply it to both kinds of finding. A dependency id is a hash of origin (configuration or source), the group key, and, for unresolved findings only, the owning application.

- Source: the existing group key (category, status, literal type, destination).
- Configuration: kind, status and destination. Unresolved: the types and names of all its references, sorted; if any has no name, the finding alone.
- Unresolved and unassigned: the owning project takes the place of the application.

**Rationale**: FR-017 and FR-017a. Keeping origin in the hash means configuration and source never merge before Feature 4. The input is only masked text, as today.

## R6 — Sending the results

**Decision**: Protocol 1.3 adds optional batch arrays for applications, review projects, dependencies, relationships and unassigned evidence, sent after all findings. Evidence is referred to by finding id, at most 100 per record.

**Rationale**: Findings keep streaming as now, so progress and cancellation behave as before.

## R7 — Bounding the output

**Decision**: At most 100,000 application-to-evidence links per scan. A finding gets all its links or none; from the first that does not fit, the remaining findings are reported as unassigned with the reason `attribution_limit`, with a diagnostic, and the scan is partial.

**Rationale**: A library referenced by many applications multiplies links (10,000 findings × 100 applications is a million). The limit keeps the panel usable and still loses no finding (FR-010).

## R8 — The existing graph schemas

**Decision**: Rewrite the Feature 0 placeholder schemas `application`, `external-dependency` and `attribution`, and their examples. Remove `source-evidence` if nothing refers to it afterwards.

**Rationale**: They were never produced or consumed. They lack the desktop type, and they embed copies of evidence that findings already carry.

## R9 — Results while a scan is unfinished

**Decision**: Until attribution arrives, and if a scan is cancelled or fails first, the panel lists findings under **Not yet organised**, with the same detail as before.

**Rationale**: Results are organised by application only at the end, but the existing behaviour of showing partial results must survive (FR-001).

## R10 — Documented library lists

**Decision**:

| Signal | Packages, SDKs or properties |
|---|---|
| Benchmarking, build automation | `BenchmarkDotNet`, `Nuke.Common`, `Cake.Frosting`, `Bullseye` |
| Orchestration host | `Aspire.Hosting.AppHost`, `Aspire.AppHost.Sdk`, `IsAspireHost` |
| Azure Functions | `AzureFunctionsVersion`, `Microsoft.NET.Sdk.Functions`, `Microsoft.Azure.Functions.Worker.Sdk`, or `Microsoft.Azure.Functions.Worker` with an executable output |

**Rationale**: Each is a declaration only a project of that kind normally makes. `Microsoft.Azure.Functions.Worker` alone is not enough, because shared libraries reference it.

## R11 — Extending the test-project rule

**Decision**: `TestProjectDetector` also counts its test packages when they come, without a condition, from the nearest `Directory.Build.props` or as a `GlobalPackageReference` in the nearest `Directory.Packages.props`, and recognises the legacy test project type. Configuration and source discovery use the same detector, so they skip these projects too.

**Rationale**: FR-003a. Without it such a project would be listed as a console application. Conditional packages are ignored because a shared file often adds them only to test projects, and counting them would mark every project as a test.

**Alternatives**: Applying the wider rule only in attribution (the same files would be scanned as production code and then belong to a test project).

## R12 — Wildcard includes

**Decision**: Match `*`, `?` and `**` in include items against the list of files the walk already found.

**Rationale**: Sharing source by wildcard is common. Matching a known list cannot reach outside the workspace or follow links, and evaluates nothing. Source discovery's own rule for files in test folders still uses literal includes only.
