# ADR 0003: Production source discovery

- **Status:** Accepted
- **Date:** 2026-12-10
- **Feature:** F2, Production source-code discovery ([plan](../../specs/003-source-code-discovery/plan.md))

## Context

Features 0 and 1 deliberately kept the analyzer away from source code: no Roslyn, one scan method for configuration, a scope guard that forbids any mention of network or environment APIs, and a Webview that cannot cause a file to open. Finding references in C# source needs each of these to change.

## Decision

Protocol 1.2 adds one method, `scanWorkspace`, which scans configuration and then source ([contract](../../specs/003-source-code-discovery/contracts/analyzer-workspace-scan-protocol.md)). The major version stays 1.

| Earlier decision                                   | Change                                                | Reason                                         |
| -------------------------------------------------- | ----------------------------------------------------- | ---------------------------------------------- |
| No Roslyn (F0 FR-032)                              | Allowed in `OutboundLens.Analyzer.Source` only        | This is the feature                            |
| Analyzer methods are `health`, `scanConfiguration` | Adds `scanWorkspace`; the extension now uses it       | One scan covers both                           |
| Network and environment bans match any mention     | They match code only, not string literals or comments | The pattern catalogue must name those APIs     |
| The Webview cannot cause files to open             | It may ask to open a reported finding, by id          | Navigation is required                         |
| Source navigation belongs to F6 (F1 FR-024)        | Opening source occurrences moves to F2                | Required by this feature's acceptance criteria |

Related choices:

- **Compile source only.** Each project is compiled from its source files with the core library as the sole reference. MSBuild, restore, source generators and assembly loading are never used, so nothing from the repository runs and results do not depend on what is installed. Types from packages are matched by name and imported namespace.
- **Read only the destination.** For each catalogued pattern, only the argument that names the destination is looked at. No code snippet leaves the analyzer, and a single factory creates source findings using the F1 masking rules.
- **Check nesting before parsing.** Parts of the Roslyn parser and lexer recurse without a limit, and a stack overflow ends the process. Text is checked for deep nesting before it is parsed, and the tree again before it is compiled. The first check is a heuristic: it stops accidental and ordinary hostile input, not every construction.
- **Open by id.** The Webview sends a finding id, never a path or position. The host opens only a location it received from the analyzer, inside the folder it scanned.
- **Group in the Webview.** The analyzer streams every occurrence with a group key made only from masked output.

## Consequences

- The VSIX grows by the C# compiler assemblies.
- `scanConfiguration` still works for a host speaking protocol 1.1.
- A reference to a type that the repository neither declares nor imports by its usual namespace can only be reported as inferred.
