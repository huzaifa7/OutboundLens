# ADR 0001: Analyzer packaging and runtime strategy

- **Status:** Accepted
- **Date:** 2026-12-08
- **Feature:** F0, Repository and extension foundation (FR-031, research R5)

## Context

OutboundLens runs its .NET analyzer as a separate process started by the VS Code extension host (FR-023). The analyzer has to reach users inside the VSIX, and it needs a .NET runtime to run. Three things pull against each other:

- what the user must have installed;
- the size of the VSIX and the number of builds;
- compatibility with Roslyn, which arrives in Feature 1.

Building the analyzer and running it are separate concerns, so this decision covers each in turn.

## Decision

### Build toolchain: the .NET 10 SDK, pinned

- `global.json` pins SDK `10.0.404` with `rollForward: latestFeature`, so every build uses a .NET 10 SDK (10.0.x) and never a newer major version such as 11, even when one is installed.
- Local development and CI use the same SDK line; `actions/setup-dotnet` installs it from `global.json`.
- NuGet restores run in locked mode (`packages.lock.json`; FR-018a), so a build is reproducible from the lock files.

### Runtime requirement: .NET 10 or newer, framework-dependent

- The analyzer is published **framework-dependent** as a portable `net10.0` DLL (`OutboundLens.Analyzer.dll`) with `RollForward=Major`. It runs on the .NET 10 runtime or any newer major runtime the user has.
- One cross-platform VSIX carries it under `dist/analyzer/`. There is no per-OS build.
- The extension finds `dotnet` from the user- or machine-scoped setting `outboundLens.dotnetPath`, which a workspace cannot set (FR-023b), and otherwise from `PATH`. It checks `dotnet --list-runtimes` for a `Microsoft.NETCore.App` runtime of major version 10 or later.
- If no suitable runtime is found, the user gets the actionable diagnostic `analyzer.runtime_not_found`, which explains how to install .NET 10 or set the path. The extension keeps running (FR-026).

## Consequences

- **Positive:**
  - The VSIX is small: about 180 KB in F0, compared with roughly 70 MB per OS for self-contained builds.
  - One build serves every platform.
  - Feature 1's Roslyn dependency carries no trimming or self-contained compatibility risk.
- **Negative:** users need a .NET 10 or later runtime. For OutboundLens's audience, people analysing .NET repositories, this is almost always already installed.
- **Neutral:** a future major runtime (for example .NET 11) runs the analyzer through `RollForward=Major` without a rebuild. CI builds with SDK 10 only, so behaviour on a newer runtime is covered by .NET's compatibility guarantees, not by tests.

## Alternatives considered

| Alternative                                                                                | Why it was rejected                                                                                                                                                               |
| ------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Self-contained, platform-specific VSIXs (`vsce --target win32-x64`, `linux-x64` and so on) | No prerequisites for users, but about 70 MB per platform, a publish-and-test matrix per OS, and trimming or self-contained risk for Roslyn.                                       |
| Acquiring the runtime through the .NET Install Tool extension                              | Adds an extension dependency and a network download at first use, which conflicts with local-first expectations. Deferred rather than rejected outright: see the revisit trigger. |
| Pinning the runtime to exactly .NET 10 (no roll-forward)                                   | Would fail for users who have only a newer runtime, for no benefit.                                                                                                               |

## Revisit trigger

Revisit this decision before publishing to the Visual Studio Marketplace, or as soon as users report missing or too-old runtimes. The likely change then is runtime acquisition through the .NET Install Tool, or platform-specific VSIXs.
