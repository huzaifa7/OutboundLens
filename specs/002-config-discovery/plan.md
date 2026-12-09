# Implementation Plan: Configuration Discovery (Feature 1)

**Branch**: `002-config-discovery` | **Date**: 2026-12-09 | **Spec**: [spec.md](spec.md)

**Input**: Feature specification from `/specs/002-config-discovery/spec.md`

## Summary

Add the first real analysis to the F0 walking skeleton. A "Scan Workspace" action sends the open folder paths to the .NET analyzer, which walks them, parses supported JSON and XML configuration, recognises external values, masks them, and streams findings and diagnostics back. The extension host validates every line and shows a simple list in the existing panel, with progress and cancellation.

Technical approach ([research.md](research.md)): one new analyzer method, `scanConfiguration`, in protocol 1.1 with streamed messages; a new analyzer library for file access and discovery; platform parsers only (no new dependencies); masking inside the analyzer so raw values never cross the process boundary.

## Technical Context

**Language/Version**: C# on .NET 10 (analyzer); TypeScript 6 on Node 24 (extension host, Webview)

**Primary Dependencies**: Existing only. `System.Text.Json` and `System.Xml` (platform), VS Code API, React, Ajv-generated validators. No new packages. Git, if installed, is used only to detect ignored files.

**Storage**: None. Results are held in extension-host memory for the session.

**Testing**: xunit.v3 (analyzer unit and integration), Vitest (extension and Webview unit, scripts), VS Code test runner (integration and e2e)

**Target Platform**: VS Code 1.149+ on Windows x64 and Linux x64

**Project Type**: VS Code extension with an out-of-process analyzer

**Performance Goals**: 10,000 files including 200 configuration files in under 30 s (SC-006); cancellation within 2 s (SC-007)

**Constraints**: Offline; no environment-variable reads; protocol lines of at most 1 MiB; configuration files of at most 5 MB; nesting depth of at most 64; values over 8,192 characters masked whole; at most 10,000 findings per scan

**Scale/Scope**: One analyzer method, one new .NET library, three new contract schemas, four new Webview message types, one results view

## Constitution Check

*GATE: Passed before Phase 0 and re-checked after Phase 1 design.*

| Principle | Gate | Design response | Result |
|---|---|---|---|
| I — Product integrity | No non-dependency graph concepts; test, generated, build, vendor content excluded | Findings are configuration evidence only; exclusion rules are documented and tested ([rules](contracts/configuration-discovery-rules.md) §1–2) | Pass |
| II — Evidence-based analysis | Every finding traceable; confidence explicit; partial results | Each finding has a location, key path and status; per-file failures become diagnostics | Pass |
| III — Local-first privacy | No transmission, no secret or environment resolution, masked before display, untrusted input | Masking happens in the analyzer; no network code; parsers reject DTDs; Git is run with repository-controlled execution disabled (research R6) | Pass |
| IV — Architectural discipline | Scanning outside host and Webview; versioned validated contracts | File access only in the new analyzer library; every streamed line is schema-validated; the Webview receives view data only | Pass |
| V — Test-first | Failing test first; negative and security paths | Fixtures with expected results and canaries are written before the parsers | Pass |
| VI — Quality | Progress, cancellation, diagnostics, accessibility, measured performance | Streamed progress, process-tree cancel, keyboard-operable list with text labels and theme variables, generated performance fixture | Pass |
| VII — Specification governance | Changes to earlier decisions recorded | See "Changes to Feature 0 decisions" below | Pass |

No constitutional exceptions are requested.

### Changes to Feature 0 decisions

These are deliberate and are recorded in `docs/adr/0002-configuration-scan-protocol.md` and the architecture reference. The delivered F0 spec is not rewritten.

| F0 decision | Change | Reason |
|---|---|---|
| One response line per request | A scan emits progress and batch lines before its final response | Progress is required, and results can exceed the 1 MiB line limit |
| Fixed 15 s analyzer timeout | Health keeps it; a scan uses a 30 s no-output timeout and a 10 min cap | A scan's duration depends on repository size |
| Every contract path is workspace-relative (F0 FR-021a) | The scan **request** carries absolute workspace folder paths; every path in results stays relative | The analyzer must be told where to read |
| Analyzer reads no files | The new library reads files inside the workspace folders | This is the feature |
| Scope guard allows only `health` | Allows `health` and `scanConfiguration`; still forbids file access in the host and Webview, and adds a ban on environment reads in the analyzer | New method; keeps the other guarantees |

## Project Structure

### Documentation (this feature)

```text
specs/002-config-discovery/
├── plan.md
├── research.md
├── data-model.md
├── quickstart.md
├── contracts/
│   ├── analyzer-scan-protocol.md
│   ├── webview-scan-messages.md
│   └── configuration-discovery-rules.md
└── tasks.md              # created by /speckit-tasks
```

### Source Code (repository root)

```text
src/
├── contracts/schemas/
│   ├── configuration-finding.schema.json       # new
│   ├── scan-summary.schema.json                # new
│   ├── analyzer-notification.schema.json       # new (progress, batch)
│   ├── analyzer-request.schema.json            # + scanConfiguration
│   ├── analyzer-response.schema.json           # result: health or scan summary
│   └── webview-message.schema.json             # + 4 message types
├── analyzer/src/
│   ├── OutboundLens.Analyzer/                  # wires dispatcher to discovery, writes lines
│   ├── OutboundLens.Analyzer.Core/             # protocol only; stays free of file access
│   └── OutboundLens.Analyzer.Configuration/    # new
│       ├── Files/          # workspace walk, exclusions, test projects, Git ignore status
│       ├── Parsing/        # JSON and XML to (key path, value, position)
│       ├── Recognition/    # value kinds, references, local addresses
│       ├── Masking/        # masked value and safe label
│       └── ConfigurationScanner.cs
├── extension/src/
│   ├── analyzer/analyzer-client.ts             # + scan(), streaming, cancel
│   ├── scan/scan-controller.ts                 # new: command, progress, result state
│   └── panel/                                  # + routing and session messages
└── webview/src/
    ├── App.tsx
    └── results/ResultsList.tsx                 # new

tests/
├── analyzer-unit/          # recognition, masking, parsing, exclusions
├── analyzer-integration/   # real process over fixture workspaces
├── extension-unit/         # streaming client, scan controller, routing
├── webview-unit/           # results list states and accessibility
├── extension-integration/  # command to results in a real editor
├── extension-e2e/
├── scripts-unit/           # updated scope guard and fixture policy
└── fixtures/config-discovery/   # new, with expected-findings.json

docs/
├── configuration-discovery.md               # new user documentation (FR-022)
└── adr/0002-configuration-scan-protocol.md  # new
```

**Structure Decision**: Keep the F0 layout. The only new project is `OutboundLens.Analyzer.Configuration`, so that protocol handling stays free of file access and later discovery (Feature 2) can sit beside it.

## Delivery order

1. Contracts and protocol 1.1, with valid and invalid examples.
2. JSON discovery with masking, end to end in the analyzer (User Stories 1 and 2).
3. Host streaming client, scan command and results list: first demonstrable increment.
4. XML configuration (User Story 3).
5. Unresolved references (User Story 4).
6. Diagnostics, cancellation, Git-ignored marking, performance (User Story 5).
7. Documentation, ADR and architecture update.

Masking ships with the first recogniser; no step may return a value that has not been through it.

## Complexity Tracking

No constitution violations.
