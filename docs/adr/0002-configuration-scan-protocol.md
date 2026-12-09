# ADR 0002: Configuration scan protocol

- **Status:** Accepted
- **Date:** 2026-12-09
- **Feature:** F1, Configuration discovery ([plan](../../specs/002-config-discovery/plan.md))

## Context

Feature 0 gave the extension host and the analyzer a minimal protocol: one `health` request per process, one response line, a fixed 15 second timeout, workspace-relative paths only, and an analyzer that read no files. Scanning a repository for configuration does not fit inside those decisions.

## Decision

Protocol 1.1 adds one method, `scanConfiguration` ([contract](../../specs/002-config-discovery/contracts/analyzer-scan-protocol.md)). The major version stays 1.

| Feature 0 decision                                     | Change                                                                                                                                           | Reason                                                            |
| ------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------- |
| One response line per request                          | A scan emits progress and batch lines before its final response                                                                                  | Progress is required, and results can exceed the 1 MiB line limit |
| Fixed 15 s analyzer timeout                            | Health keeps it; a scan uses a 30 s no-output timeout and a 10 min cap                                                                           | A scan's duration depends on repository size                      |
| Every contract path is workspace-relative (F0 FR-021a) | The scan **request** carries absolute workspace folder paths; every path in results stays relative                                               | The analyzer must be told where to read                           |
| Analyzer reads no files                                | A new library, `OutboundLens.Analyzer.Configuration`, reads files inside the workspace folders                                                   | This is the feature                                               |
| Scope guard allows only `health`                       | It allows `health` and `scanConfiguration`; it still forbids file access in the host and Webview, and now bans environment reads in the analyzer | New method; keeps the other guarantees                            |

Related choices:

- **Cancel by ending the process.** The host kills the analyzer's process tree. The analyzer writes nothing, so this is safe at any moment, and it needs no cancel message.
- **Mask in the analyzer.** Raw configuration values never cross the process boundary. A single factory creates findings, and the finding type has no field for a raw value.
- **Run Git, and only Git.** `git check-ignore` is used to mark ignored files, without a shell and with `core.fsmonitor` and `core.hooksPath` disabled so that repository settings cannot start another program.

## Consequences

- A host speaking protocol 1.0 still works for `health`.
- The host must treat any bad line, unexpected id or mismatched count as a failed scan.
- Later features that analyse more of a repository can reuse the streaming, timeout and cancel behaviour.
