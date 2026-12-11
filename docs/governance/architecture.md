# OutboundLens Architecture

**Status:** Approved architecture baseline for the initial C# MVP
**Date:** 2026-12-08

## 1. Architectural intent

OutboundLens is a local-first Visual Studio Code extension that maps **deployable applications to their external dependencies**. The graph is deliberately application-centric. It is not a code navigation graph and does not model class, method, project-reference or call relationships.

The architecture separates the VS Code integration, analysis process, versioned contracts and visualisation. The .NET analyzer runs out of process so repository analysis cannot block the extension host. The graph has exactly two business node types (deployable applications and external dependencies); file/line and optional containing class/method details are source evidence shown in the inspector, not graph relationships.

## 2. Component architecture

```mermaid
flowchart TB
    subgraph VSCode["VS Code"]
        Host["Extension Host<br/>TypeScript · VS Code API"]
        Webview["React Webview<br/>React Flow · Inspector · Search · Filters"]
    end

    Contracts["Shared Contracts<br/>Versioned JSON schemas / DTOs"]

    subgraph AnalyzerProcess["Separate .NET 10 Analyzer Process"]
        Orchestrator["Analysis Orchestrator"]
        AppDiscovery["Application Boundary Discovery"]
        Config["Configuration Discovery<br/>appsettings*.json / web.config / recognised .NET XML"]
        Roslyn["Production Source Discovery<br/>Roslyn"]
        Normalize["Dependency Identity & Classification"]
        Attribution["Application Attribution<br/>Evidence + Confidence"]
        Diagnostics["Diagnostics / Partial Results"]
    end

    Host <-->|"Validated host ↔ Webview messages"| Webview
    Host <-->|"Versioned JSON over stdin / stdout"| Contracts
    Contracts <--> Orchestrator
    Orchestrator --> AppDiscovery
    Orchestrator --> Config
    Orchestrator --> Roslyn
    AppDiscovery --> Attribution
    Config --> Normalize
    Roslyn --> Normalize
    Normalize --> Attribution
    Attribution --> Diagnostics
    Attribution -->|"Application + external dependency graph data"| Contracts
    Contracts -->|"Validated analysis response"| Host
    Host -->|"Graph view model"| Webview
```

## 3. Component responsibilities

| Component | Responsibility | Must not do |
| --- | --- | --- |
| VS Code extension host | Commands, workspace lifecycle, process management, scan orchestration, progress/cancellation, message validation and source navigation | Perform Roslyn analysis or render the graph |
| React Webview | Application/dependency graph, inspector, search, filters, legend, accessible interaction and visual state | Read/scan repository files or own analyzer facts |
| Shared contracts | Versioned request/response schemas, application/dependency records, source evidence, attribution confidence and diagnostics | Contain UI framework or C# syntax dependencies |
| Analysis orchestrator | Coordinate a repository scan and aggregate results/diagnostics | Depend on VS Code or React APIs |
| Application boundary discovery | Identify executable .NET application types (ASP.NET Core APIs/web apps, Azure Functions, Worker Services and console apps) using explicit, testable project/SDK metadata rules | Treat every project, class library, test project or build/tooling project as a deployable application |
| Configuration discovery | Parse `appsettings*.json`, `web.config` and recognised .NET XML configuration structures (initially including `app.config`); capture environment-variable references as unresolved evidence only | Read environment-variable values, resolve secrets or retrieve credential values |
| Production source discovery | Use Roslyn syntax/semantic analysis to identify supported HTTP/API, database, messaging, caching and storage dependency patterns in production C#; retain file/line and optional containing class/method evidence when reliable | Include test-only/generated/vendor/build output; infer caller chains/runtime behaviour; or create class/method graph nodes/edges |
| Identity and classification | Normalize/group equivalent dependency candidates and assign evidence-backed categories | Merge distinct resources merely because they share a host |
| Application attribution | Associate discovered external dependencies with deployable applications where evidence supports the relationship; preserve confidence and unresolved/shared status | Guess ownership when evidence is ambiguous |
| Diagnostics | Report unsupported inputs, malformed files, partial results and analysis failures | Fail the whole scan because one input is malformed |

## 4. Analysis and data flow

1. The extension host identifies the opened workspace and starts the separate analyzer process.
2. The host sends a versioned analysis request over standard input. The request contains workspace context and supported analysis options, not source-code contents.
3. The analyzer discovers deployable application boundaries and excludes test projects, generated code, build output and dependency/vendor directories according to documented rules.
4. Configuration discovery parses `appsettings*.json`, `web.config` and recognised .NET XML configuration structures (initially including `app.config`). Environment-variable references are recorded as unresolved references only; values are not read. Roslyn scans supported production C# patterns across HTTP/API, database, messaging, caching and storage, retaining file/line evidence and optional containing class/method metadata where reliable.
5. Candidate references are normalized and classified into broad categories (HTTP/API, Database, Messaging, Cache, Storage, Other/Unclassified). Provider-specific names remain dependency details. Every candidate retains source evidence (file, line/column, configuration key/path or source symbol/pattern, and optional containing class/method metadata).
6. Attribution associates dependencies with applications only where static evidence is sufficient. Shared or ambiguous dependencies remain explicitly shared/unattributed or unresolved; the analyzer must not fabricate an owner.
7. The analyzer returns application records, external dependency records, application-to-dependency relationships, evidence, confidence and diagnostics through the versioned response contract.
8. The extension host validates the response and derives a graph view model. It sends the graph data to the Webview through validated messages.
9. React Flow displays application nodes connected to external dependency nodes. Selecting a dependency opens its inspector and supports navigation to evidence locations in VS Code.

## 5. Graph semantics and analysis boundaries

The graph has exactly two business node types:

- **Application** — an executable/deployable .NET application discovered using documented project/SDK evidence.
- **External dependency** — a remote system, service, endpoint or resource referenced by supported configuration or production source.

Supported application types include ASP.NET Core APIs/web applications, Azure Functions, Worker Services and console applications. Class libraries, test projects and build/tooling projects are excluded; ambiguous project classification is surfaced for review.

An edge means: **static evidence associates this application with this external dependency**. It does not mean a runtime call was observed.

The product MUST NOT display internal class, method, project, package or call-graph nodes/edges. The inspector MAY display the containing class and method at a supported source-reference location when Roslyn establishes them reliably; this is source evidence only. The product MUST NOT infer or display caller chains, execution paths, trigger context, execution frequency, runtime reachability, live network traffic or proof of runtime use. Source evidence must not be presented as runtime telemetry.

For shared libraries, attribution to consuming applications is allowed only when the analyzer has reliable evidence. Otherwise the dependency is marked shared/unattributed or unresolved with the available evidence and confidence.

## 6. Technology and process boundaries

- Extension host: TypeScript + VS Code Extension API.
- Webview: React + TypeScript.
- Graph: React Flow (`@xyflow/react`).
- Layout: ELK.js, subject to the focused layout spike.
- Analyzer: .NET 10 + Roslyn, initially C# only.
- Configuration: `appsettings*.json`, `web.config` and recognised .NET XML configuration structures (initially including `app.config`); environment-variable references are recorded but values are never resolved.
- Host/analyzer protocol: typed, versioned JSON over standard input/output with runtime schema validation.
- Host/Webview protocol: typed messages with runtime validation and allow-listed message types.
- Analyzer process: separate from the TypeScript extension host.
- Analyzer packaging/runtime strategy (decided in F0): framework-dependent `net10.0` DLL with `RollForward=Major`, shipped in a single cross-platform VSIX and run on the user's .NET 10 or newer runtime. Builds use the .NET 10 SDK pinned by `global.json`. See [ADR 0001](../adr/0001-analyzer-packaging.md).
- Host/analyzer framing (decided in F0): newline-delimited JSON (NDJSON) over stdin/stdout, one request per process in F0, at most 1 MiB per line, protocol version `MAJOR.MINOR` with same-major compatibility.
- Configuration scan (decided in F1): protocol 1.1 adds `scanConfiguration`, which streams progress and batches of findings before its response. The request carries absolute workspace folder paths; every path in results is relative. The host cancels by killing the analyzer, and stops a scan after 30 s without output or 10 minutes in total. See [ADR 0002](../adr/0002-configuration-scan-protocol.md).
- Workspace scan (decided in F2): protocol 1.2 adds `scanWorkspace`, which scans configuration and then production C# source, sharing one limit of 10,000 findings. The extension uses it. See [ADR 0003](../adr/0003-source-discovery.md).
- Source library (decided in F2): `OutboundLens.Analyzer.Source` is the only code that uses Roslyn. It compiles source files alone — no MSBuild, restore, source generators or assembly loading — reads only the argument that names a destination, masks it with the F1 rules, and checks nesting depth before parsing.
- Application attribution (decided in F3): protocol 1.3 adds applications, projects needing review, dependencies, relationships and unassigned evidence to `scanWorkspace`. `OutboundLens.Analyzer.Attribution` reads project files as XML, never evaluating them, and passes only source findings from a library to the applications that reference it. Supported application types also include desktop applications. See [ADR 0004](../adr/0004-application-attribution.md).
- Classification and grouping (decided in F4): protocol 1.4 gives each dependency a category, an optional product, a status and an identifier that is stable between scans. Configuration and source evidence for one normalised destination is one dependency, and code that reads a setting is matched by name to the declarations the same application has. All of it is computed in the attribution library from masked text. See [ADR 0005](../adr/0005-dependency-classification.md).
- Opening source (decided in F2): the Webview names a finding by id; the host opens only a location it holds from the analyzer, inside a folder it scanned.
- Configuration library (decided in F1): `OutboundLens.Analyzer.Configuration` finds, parses, recognises and masks configuration. Values are masked before they leave the analyzer.
- External programs (decided in F1): the analyzer runs only Git, only to find ignored files, with the repository settings that could start another program disabled.
- Contracts (decided in F0): JSON Schema 2020-12 schemas in `src/contracts/schemas` are canonical; TypeScript types and precompiled Ajv standalone validators are generated from them and checked for freshness in CI.
- .NET solution format (decided in F0): `.slnx` (`src/analyzer/OutboundLens.Analyzer.slnx`).

## 7. Quality and security boundaries

- Analysis is local-first. Repository source, configuration contents and dependency inventory are not sent to remote services.
- The Webview does not scan files; the analyzer does not depend on UI frameworks or VS Code APIs.
- Every trust-boundary message is validated at runtime.
- Webview isolation (decided in F0): the content-security policy denies everything by default, allows scripts only through a per-render nonce, and allows styles, images and fonts only from the extension's own Webview resources, with no network access. Local resources are limited to the built Webview assets.
- Analyzer environment (decided in F0): the analyzer process receives only an allow-list of variables needed to start the .NET runtime and find a temporary directory, never the editor's full environment. It never reads environment values for analysis.
- Repository-derived labels and paths are untrusted input and must be rendered safely.
- Credentials and secrets are masked and excluded from logs.
- Malformed files produce diagnostics and partial results rather than terminating the entire scan.
- Long-running analysis supports progress and cancellation without blocking the extension host.
- Unit, integration and VS Code extension tests follow the same component boundaries.

## 8. Related engineering baseline

The OutboundLens Product Requirements records the product requirements and delivery backlog. The repository's `constitution.md` is the governing engineering baseline and links to this architecture reference.

## 9. Engineering standards

Operational engineering procedures are maintained separately in the OutboundLens Engineering Standards page. This covers repository governance, CI workflows, F0 walking-skeleton verification, testing layers, pull-request quality gates and the Spec Kit execution/flow-back process. The constitution remains the governing authority; this architecture page and the engineering standards are subordinate references.