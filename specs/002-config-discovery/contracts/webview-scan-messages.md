# Contract: Webview Messages for Scanning

Extends [the F0 allow-list](../../001-repo-extension-foundation/contracts/webview-messages.md). All messages are validated on both sides; unknown or invalid messages are rejected and logged by type only.

| Type | Direction | Payload |
|---|---|---|
| `webview/requestScan` | Webview → Host | `{}` — the host chooses the folders; the Webview never sends paths |
| `webview/cancelScan` | Webview → Host | `{}` |
| `host/scanStatus` | Host → Webview | `{state, progress?, summary?, diagnostic?}`; state: `idle`, `running`, `complete`, `partial`, `cancelled`, `failed`, `no_workspace` |
| `host/scanResults` | Host → Webview | `{reset: boolean, findings: ConfigurationFinding[], diagnostics: Diagnostic[], folderNames: string[]}`; `reset` replaces what is shown, otherwise append |

On `webview/ready` the host sends the current status and any held results.

## Editor surface

| Item | Behaviour |
|---|---|
| Command `outboundLens.scan` ("OutboundLens: Scan Workspace") | Opens the panel and starts a scan (one action, SC-008) |
| Progress notification | Shown while running, with Cancel |
| Panel buttons | "Scan workspace" and, while running, "Cancel" |

## Results view

- Sections: **Dependencies**, **Unresolved**, **Problems**, each with a count.
- Each finding shows kind, status, label, masked value, file, key path and line, plus the text tags "Local" and "Git-ignored" where they apply. The folder name is shown when there is more than one.
- States: not scanned, scanning, complete, partial, cancelled, failed, no configuration files found, no folder open.
- Keyboard operable; state changes announced politely; theme variables only; no meaning carried by colour alone.
- All repository-derived text is rendered as text nodes.
