# ADR 0006: Dependency graph

- **Status:** Accepted
- **Date:** 2026-12-11
- **Feature:** F5, Interactive dependency graph ([plan](../../specs/006-dependency-graph/plan.md))

## Context

Feature 5 makes the graph the main view of a scan. The product requirements approve React Flow for drawing it and ELK.js for arranging it, subject to a spike ([research](../../specs/006-dependency-graph/research.md)). The graph also has to stay on screen during a new scan and come back as it was left, although VS Code destroys the Webview whenever the panel is hidden.

## Decision

**React Flow** (`@xyflow/react`, MIT) draws the graph. It works under the panel's content security policy unchanged. Its own keyboard handling is switched off, because it makes every node a tab stop; ours makes the graph one tab stop with arrow keys inside it.

**Our own layout, not ELK.js.** A small function puts applications in a column on the left and dependencies to the right, grouped by category.

- `elkjs` is licensed `EPL-2.0 OR GPL-3.0-or-later`. Neither is on the allow-list.
- Lines only run from left to right between two kinds of node, so no graph-layout algorithm is needed.
- Keeping nodes the user has moved where they are is simple when we choose the places ourselves.

**The extension host holds what must survive the Webview.**

- _Earlier results._ During a new scan the host collects the new results separately. A complete or partial scan replaces the old ones at once; a failed or cancelled one is discarded. The status says `showingEarlierResults` meanwhile.
- _The view._ Which view is open, the selection, moved nodes and zoom are held in memory by the host and sent back when the Webview loads. They are never written with `setState` or to disk, and hold only identifiers and numbers.

**Protocol 1.5** adds `projectFilesFound` to the scan summary, `showingEarlierResults` to the scan status, and one message each way for the view ([contract](../../specs/006-dependency-graph/contracts/protocol-1.5.md)). The major version stays 1.

## Consequences

- No attempt is made to reduce crossing lines beyond ordering, and a line to a far column can pass behind a nearer node. If that proves hard to read, a layout library with an acceptable licence can replace the one function.
- During a re-scan the list view no longer fills up as results arrive, and cancelling a re-scan discards what it had found. A first scan behaves as before.
- The architecture reference names ELK.js and needs updating to match this decision.
