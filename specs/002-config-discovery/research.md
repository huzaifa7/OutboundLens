# Research: Configuration Discovery

No unknowns remain. Each decision below was made against the delivered F0 code.

## R1 — Streaming scan protocol

- **Decision**: Add method `scanConfiguration`, protocol `1.1`. Before the final response the analyzer writes notification lines (`progress`, `batch`) carrying the request id. The final response holds only the summary.
- **Rationale**: F0 caps a line at 1 MiB and allows one line per request. A large repository can exceed the cap, and progress needs output while the scan runs. Batching keeps NDJSON, process-per-request and per-line validation.
- **Alternatives**: Raise the line limit (no progress, unbounded memory); write results to a temporary file (puts findings on disk); long-running server process (lifecycle work that belongs to Feature 8).

## R2 — Cancellation and timeouts

- **Decision**: The host cancels by killing the analyzer process tree, reusing `killProcessTree`. Findings already received are kept and the scan is marked cancelled. A scan times out after 30 s without output, or 10 min in total. Progress is sent at least every 500 ms while files are being processed.
- **Rationale**: Meets SC-007 without a cancel message or a second reader on stdin. The analyzer writes nothing to disk, so killing it is safe.
- **Alternatives**: Cooperative cancel request over stdin (more protocol, no user benefit).

## R3 — JSON parsing

- **Decision**: `Utf8JsonReader` with comments skipped, trailing commas allowed and maximum depth 64. Line and column are computed from token byte offsets. UTF-16 files with a byte-order mark are transcoded first.
- **Rationale**: Reports every occurrence of a duplicate key with its position, which `JsonDocument` does not. No dependency.
- **Alternatives**: `JsonDocument` (no positions); Newtonsoft.Json (new dependency).

## R4 — XML parsing

- **Decision**: `XmlReader` with `DtdProcessing.Prohibit`, `XmlResolver = null`, a character limit matching the file limit and a depth check; positions from `IXmlLineInfo`.
- **Rationale**: Closes external-entity and expansion attacks (FR-021) using the platform.
- **Alternatives**: `XDocument` over a default reader (easier to misconfigure, loads the whole tree).

## R5 — Test project detection

- **Decision**: A directory is a test project if it holds a `.csproj`, `.fsproj` or `.vbproj` that sets `IsTestProject` to `true`, uses the `MSTest.Sdk` SDK, or references `Microsoft.NET.Test.Sdk`, `xunit`, `xunit.v3`, `NUnit` or `MSTest.TestFramework`. That directory and everything under it is excluded. Project names are not used. Project files are read as XML, never evaluated by MSBuild.
- **Rationale**: Explicit and testable; running MSBuild would execute repository-controlled code. Feature 3 can reuse the rule.
- **Limitation**: A property set only in an imported `.props` file is not seen. Document this.

## R6 — Git ignore status

- **Decision**: After discovery, run `git -C <folder> -c core.fsmonitor=false -c core.hooksPath= check-ignore --stdin -z` once per workspace folder, with the candidate paths on stdin, a 10 s timeout and no shell. Any failure (Git missing, not a repository, timeout) means no file is marked.
- **Rationale**: Git's own rules (nested ignore files, negation, global excludes, tracked files) are hard to reproduce correctly. The overrides stop repository configuration from starting other programs. The extension is already disabled in untrusted workspaces. The working directory of the process is the extension folder, so a `git` executable planted in the workspace is not picked up.
- **Alternatives**: Own `.gitignore` matcher (likely subtly wrong); an ignore-matching package (new dependency, partial semantics); the VS Code Git extension API (moves file handling into the host).

## R7 — Where masking happens

- **Decision**: In the analyzer, as the only way to construct a finding. The finding type has no field that can hold a raw value. Anything not confidently parsed is masked whole.
- **Rationale**: FR-016 and Principle III; a raw value cannot be leaked by a later layer that never receives it. The host log redactor stays as a second line of defence.
- **Alternatives**: Mask in the host (raw secrets cross the process boundary).

## R8 — A new finding contract

- **Decision**: New `configuration-finding` schema, reusing `source-location`, `confidence` and `diagnostic`. The F0 `external-dependency` schema is not used yet.
- **Rationale**: `external-dependency` requires a category and a grouped identity, which are Feature 4. Findings are the input to that step.
- **Alternatives**: Fill category with "Other" (presents a guess as a fact).

## R9 — Walking the workspace

- **Decision**: A manual depth-first walk in ordinal name order, pruning excluded directories before entering them. Directory links are never followed; a file link is read only if its resolved target is inside the workspace folder.
- **Rationale**: Deterministic (FR-015), fast, and cannot loop or escape. A directory linked from inside the workspace is still reached by its real path.

## R10 — Results view

- **Decision**: A semantic list with three sections (dependencies, unresolved, problems) in the existing React panel, using VS Code theme variables. The host keeps the last result in memory and resends it when the panel is reopened or shown again. The Webview does not persist it.
- **Rationale**: Meets FR-003 and the accessibility principle without UI that Features 5–7 will replace. The panel discards its state when hidden.
