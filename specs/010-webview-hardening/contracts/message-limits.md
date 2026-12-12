# Contract: message limits

The shapes of the messages are in `src/contracts/schemas/webview-message.schema.json` (protocol 1.8) and do not change in this feature. This contract states which limits apply and the one that is new.

## Panel to host

| Limit | Value | Where | Status |
| --- | --- | --- | --- |
| Must be an object | Yes | Router | Existing (`not_object`) |
| Type must be on the allow-list | Yes | Router | Existing (`type_not_allowed`) |
| Protocol version compatible | Same major | Router | Existing (`protocol_version`) |
| Shape, field types, required and extra fields | The schema | Router | Existing (`schema`) |
| Saved view: moved nodes | At most 5,000 | Schema | Existing |
| Saved view: search text | At most 500 characters | Schema | Existing |
| **Serialised size of one message** | **At most 1 MiB** | **Router, before the schema check** | **New (`too_large`)** |

The ceiling is checked first so that an oversized message costs one length check, not a full schema walk. 1 MiB matches the limit on one line from the analyzer. The largest valid message the panel can send is a saved view with 5,000 moved nodes, which is well under it.

A refused message is logged as `webview.message_rejected` with its sanitised type and the reason code, and never with its payload.

## Host to panel

| Limit | Value | Where | Status |
| --- | --- | --- | --- |
| Shape, field types, required and extra fields | The schema | The panel's checker (`bridge.ts`) | Existing |
| Protocol version compatible | Same major | The panel's checker | Existing |
| Scan results: folder names | At most 50 names of at most 255 characters | Schema | Existing |
| Size | No ceiling | | The host builds these messages after the analyzer's own limits; the cost of the largest is measured (spec FR-022, FR-023) |

A message the panel refuses leaves what it showed unchanged and is not shown to the person as an error with the payload.

## Not changed

- The version stays 1.8; no field, type or example changes.
- The analyzer messages, which are checked by the host on their own contract, are unchanged.
