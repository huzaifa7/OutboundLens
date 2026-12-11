# Contract: Dependency Entry

The sections of the [application view](../../004-application-attribution/contracts/webview-application-view.md) are unchanged. This replaces its "A dependency".

## Heading

Label, value, category, product and status describe the dependency and are the same in every section. Count, origin and evidence rows cover only that section's findings.

| Part | Content |
|---|---|
| Label and masked value | From the first finding not matched by setting name |
| Category | Colour swatch and name: "HTTP/API", "Database", "Messaging", "Cache", "Storage", "Other / Unclassified" |
| Product | Fixed text for the product id, when there is one |
| Status | "Confirmed", "Inferred" or "Unresolved" |
| Count | "3 occurrences" |
| Origin | "From configuration", "From source" or "From configuration and source" |
| Library, reasons, Local, Git-ignored | As now |

## Evidence rows

As now, and in addition:

- each row says "Configuration" or "Source";
- a row whose status differs from the dependency's shows its own status;
- a configuration row shows its kind (for example "Connection string") and its masked value when it differs from the heading's;
- a matched row says **Matched by setting name** and the key.

A fixed note, shown once when any row is matched: "Matched by setting name means a settings file defines the setting this code reads. Another source may override it when the application runs."

## Colours

| Category | Theme variable |
|---|---|
| HTTP/API | `--vscode-charts-blue` |
| Database | `--vscode-charts-purple` |
| Messaging | `--vscode-charts-orange` |
| Cache | `--vscode-charts-red` |
| Storage | `--vscode-charts-green` |
| Other / Unclassified | `--vscode-descriptionForeground` |

The swatch has a `--vscode-contrastBorder` outline in high-contrast themes and is hidden from screen readers; the name beside it carries the meaning.

## Messages

`host/scanResults` carries the changed records. No new message type. All repository text is rendered as React text nodes.
