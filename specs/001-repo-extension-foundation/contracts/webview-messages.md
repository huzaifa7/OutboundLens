# Contract: Host ↔ Webview Messages v1.0

**Schema**: `src/contracts/schemas/webview-message.schema.json` (a discriminated union on `type`) | **Decisions**: [research.md](../research.md) R2 and R6

## Envelope

```json
{"protocolVersion":"1.0","type":"host/ping","requestId":"a1b2c3d4-...","payload":{"nonce":"…"}}
```

Every message is validated on receipt against the allow-list for its direction. A message whose `type` is not allowed in that direction, or that fails its schema, is dropped and handled like this:

- The receiver logs `webview.message_rejected` or `host.message_rejected`, with only `type` (truncated to 64 characters) and a reason code.
- The payload is never logged.
- The receiver never replies with an echo of the content.

## Allow-list

| Direction | `type` | Payload | Purpose |
|---|---|---|---|
| Webview → Host | `webview/ready` | `{}` | Sent once after the React app mounts. The host starts its round-trip only after this. |
| Host → Webview | `host/ping` | `{ "nonce": string(16–64, base64url) }` | Round-trip probe (FR-028). |
| Webview → Host | `webview/pong` | `{ "nonce": string }` | Echoes the nonce. `requestId` must equal the ping's `requestId`. |
| Webview → Host | `webview/requestAnalyzerHealth` | `{}` | The user presses "Check analyzer". The e2e test triggers the same request. |
| Host → Webview | `host/analyzerHealth` | `{ "state": "ok", "health": HealthResult } \| { "state": "error", "diagnostic": Diagnostic }` | The Webview shows "Analyzer connected (placeholder) vX", or the diagnostic. |

## Webview rendering rules

- All text is rendered as React text nodes. `dangerouslySetInnerHTML` is banned by lint.
- The UI uses VS Code theme CSS variables only, so it supports light, dark and high-contrast themes.
- Controls can be reached by keyboard, and status changes are announced through `aria-live="polite"`.

## Test hooks

`activate()` returns an `OutboundLensTestApi`. Only the extension-integration and extension-e2e harnesses use it:

```ts
interface OutboundLensTestApi {
  whenPanelReady(): Promise<void>;          // resolves after webview/ready
  pingWebview(): Promise<{ roundTripMs: number }>;   // host/ping → webview/pong validated
  lastAnalyzerHealth(): AnalyzerHealthMessage | undefined;
  injectRawWebviewMessage(raw: unknown): RouteOutcome; // drives rejection tests; reports accepted or the rejection reason
  logOutput(): readonly string[];                    // OutboundLens log lines captured in test runs, for the canary check (SC-008)
  activationMs(): number | undefined;                // bundle's first statement → activate() returned (SC-011)
}
```

This API exposes no repository data. It only reports message outcomes and the (already redacted) log lines. The log copy is kept only when the extension runs in development or test mode, never in production. The implementation is `src/extension/src/test-api.ts`.
