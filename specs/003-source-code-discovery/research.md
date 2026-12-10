# Research: Production Source-Code Discovery

Date: 2026-12-10. Each item records a decision made before design.

## R1 — Roslyn package

- **Decision**: Add `Microsoft.CodeAnalysis.CSharp` 5.12.0 (MIT, released 2026-11-13, not deprecated, no advisories on nuget.org). It brings `Microsoft.CodeAnalysis.Common` at the same version and the `Microsoft.CodeAnalysis.Analyzers` package. Register it in `docs/dependencies.md`.
- **Rationale**: The product requirements require Roslyn syntax and semantic analysis. Only the C# compiler library is needed.
- **Alternatives**: `Microsoft.CodeAnalysis.Workspaces.MSBuild` — rejected: it evaluates MSBuild, which can run code from the repository (FR-022). Text or regex matching — rejected: cannot tell comments, strings and types apart reliably.
- **Consequence**: The F0 scope-guard rule "no Microsoft.CodeAnalysis" is replaced (see R11). The VSIX grows by the compiler assemblies.

## R2 — Semantic model without packages

- **Decision**: Build a `CSharpCompilation` per project from the repository's own source files, with one metadata reference: the core library of the running .NET runtime. No NuGet packages, reference packs or built outputs are loaded. A referenced project is added as a compilation reference.
- **Rationale**: FR-013 requires status to be the same whether or not packages are restored, and FR-022 forbids restoring. With only the core library, every catalogued type (including `HttpClient`) is an unknown type that is judged by one uniform rule (R3), while the semantic model still gives constants, declared types of variables, and types declared in the repository.
- **Alternatives**: Load assemblies from the NuGet cache or `obj/project.assets.json` — rejected: results would differ between machines. Syntax only — rejected: cannot resolve constants across files or spot a repository's own `SqlConnection`.

## R3 — When a type is "established"

- **Decision**: A type use is established when all hold: (1) the name does not bind to a type declared in this project or a referenced one; (2) the name is fully qualified with the catalogued namespace, is a `using` alias for it, or that namespace is imported by the file, a `global using` in the project, or the project's implicit usings; (3) the call or member has the catalogued shape. Extension methods (`UseSqlServer`, `AddHttpClient`, `AddStackExchangeRedisCache`) use the method name and the namespace import.
- **Receivers**: For `x.BaseAddress = …` or `x.GetAsync(…)`, the declared or constructed type of `x` is used where the code states it. If the type of `x` is unknown but the member name and an absolute address match, the finding is `inferred`.

## R4 — Reading project files

- **Decision**: Read `.csproj` and the nearest `Directory.Build.props` as XML, never evaluated, for: `ImplicitUsings`, the `Sdk` attribute, `<Using Include>`, `<ProjectReference Include>` and literal `<Compile Include>` paths. Implicit usings are the documented fixed lists for `Microsoft.NET.Sdk`, `.Web` and `.Worker`.
- **Rationale**: The generated global-usings file lives in `obj/`, which is excluded and may not exist. Without this, `HttpClient` in an ordinary SDK project would look unimported.
- **Limits**: Conditions, property expansion and wildcards are not evaluated. A file belongs to the project in the nearest ancestor folder with a project file; files with no project form one extra compilation per workspace folder.

## R5 — Following values

- **Decision**: A destination is literal if it is: a string literal; an expression the semantic model reports as a compile-time constant; a `readonly` field (static or instance) with a literal or constant initialiser that no constructor or initialiser assigns or passes by `ref`/`out`, checking every part of a partial type; or a local variable with a literal (or constant) initialiser that is never assigned again, passed by `ref`/`out`, within its scope. Wrappers `new Uri(x)` are looked through. Interpolations and concatenations become the literal text with `<…>` in place of each variable part.
- **Rationale**: Exactly FR-011. No data-flow across methods.
- **Reference names**: `configuration["A:B"]`, `GetConnectionString("X")`, `GetValue<…>("X")` and `GetSection("X")` give a configuration-key name; `Environment.GetEnvironmentVariable("X")` gives a variable name. Anything else is unresolved with no name.

## R6 — Reusing Feature 1 recognition and masking

- **Decision**: New library `OutboundLens.Analyzer.Source`, referencing `OutboundLens.Analyzer.Configuration` and given access to its internals. A literal destination becomes a `ConfigEntry` whose key is chosen by the catalogue entry (for example `HostName`, `ConnectionString`, `BootstrapServers`, or the variable name), then goes through `ValueRecognizer` and the same maskers. Interpolation holes use the existing `<…>` reference form, which never shows a name.
- **Rationale**: One implementation of the security-critical rules (FR-020).
- **Alternatives**: Extract a third "shared" library — rejected for now: large file moves with no behaviour change.

## R7 — Protocol

- **Decision**: Protocol 1.2 adds `scanWorkspace`, which runs configuration discovery then source discovery in one process and one stream. `scanConfiguration` stays as it is. Batches gain an optional `sourceFindings` array; the summary gains optional source counts. `findingCount` counts both kinds.
- **Rationale**: One action, one progress bar, one cancel, one shared 10,000 limit (FR-001, FR-024). Additive, so existing examples stay valid.
- **Alternatives**: Two processes — rejected: two summaries to merge and the limit split across them.

## R8 — Grouping

- **Decision**: The analyzer streams one record per occurrence, each carrying a `groupKey`. The key hashes category, status, literal type and the normalised **masked** destination (lower-case scheme and host, default port and trailing slash removed, user information removed). For unresolved findings it hashes category, status, reference type and name; without a name each occurrence is its own group. The Webview collects occurrences by key.
- **Rationale**: Streaming and count checks stay as they are, and no hash is ever made from a secret.
- **Consequence**: Two destinations that differ only in a masked part (for example two webhook tokens on one host) group together. Documented as a limitation.

## R9 — Opening a location

- **Decision**: The Webview sends `webview/openSource` with the finding id, folder index and which location (`use` or `declaration`) — never a path. The host looks the finding up in its held results, joins the folder path it scanned with the finding's relative path, and opens it with `vscode.workspace.openTextDocument` and `showTextDocument`.
- **Rationale**: Only reported files can be opened (FR-015), and the host still has no direct file-system access.

## R10 — Hostile or very large input

- **Decision**: Skip files over 5 MB. After parsing, measure tree depth with an explicit stack and skip files deeper than 400 nodes (`file_too_deep`) before any semantic work. Catch per-file failures as diagnostics. Never call analyzers or source generators. Report progress during parsing so the 30 s idle timeout is not hit.
- **Rationale**: Very deep expressions can overflow the stack during binding, which would end the whole process.
- **Preprocessor**: No symbols are defined, so `#if X` blocks are skipped and `#else` blocks analysed.

## R11 — Scope guard

- **Decision**: Update `tests/scripts-unit/scope-guard.test.ts`: allow `Microsoft.CodeAnalysis` only in the Source library; allow the method `scanWorkspace`; apply the network and environment bans to code with string literals and comments removed (the catalogue must name `HttpClient` and `GetEnvironmentVariable` as text); require that `SourceFinding` is created only in its factory; forbid `Assembly.Load`, `MSBuild` and generator drivers in the Source library.

## R12 — Performance

- **Decision**: Parse each file once, in path order. Run the semantic model only on files containing a catalogue identifier or an endpoint-like name. A generated fixture of 2,000 files checks SC-006.
