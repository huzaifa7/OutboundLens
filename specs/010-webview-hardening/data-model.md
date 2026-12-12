# Data Model: Webview Security, Accessibility and Performance Hardening

Nothing here is stored by the product or sent anywhere. These are the records the tests and the report are built from. The protocol and the results the product holds do not change.

## Audit record

One place untrusted text is shown, or one kind of message.

| Field | Meaning |
| --- | --- |
| `id` | Stable name, for example `show.inspector.evidence-path` or `msg.webview.openSource` |
| `kind` | `text-sink` or `message` |
| `direction` | For a message: `panel-to-host` or `host-to-panel`. Not used for a text sink |
| `source` | What the text or message carries, and who controls it (repository, developer, product) |
| `madeSafeBy` | The control: plain-text rendering, the shape check, the type allow-list, masking, the size ceiling |
| `provedBy` | The test or tests, as `file > test name` |
| `notChecked` | Anything not covered, with the reason; empty if none |

**Rules**: every message `title` in `webview-message.schema.json` has an audit record (the drift test reads the schema); every text sink in the list has at least one `provedBy`; an empty `provedBy` fails the suite.

## Hostile corpus

An ordered list of strings, each with a name and a reason.

| Field | Meaning |
| --- | --- |
| `name` | For example `script-tag`, `event-handler`, `quote-break`, `script-address`, `placeholder`, `object-internals`, `bidi`, `zero-width`, `line-break`, `very-long`, `canary` |
| `value` | The string |
| `mustNotAppearAs` | What it must never become: an element, an attribute, a link, a style, a run script |

**Rules**: the corpus is the only source of hostile strings in the suite; the canary entry is built from the existing canary values so the no-secrets search (R5) finds it.

## Message mutant

A valid example changed in one way.

| Field | Meaning |
| --- | --- |
| `from` | The valid example it came from |
| `change` | `drop-field`, `add-field`, `change-type`, `oversize-string`, `change-version`, `change-type-name`, `too-large` |
| `direction` | Which side must refuse it |
| `expected` | `refused`, with the reason code where the router gives one |

**Rules**: every mutant is refused; no handler runs; no held state changes; the log line holds the type and reason only.

## Theme capture

The values of the theme variables the panel reads, saved once per theme.

| Field | Meaning |
| --- | --- |
| `theme` | `light`, `dark`, `high-contrast-dark`, `high-contrast-light` |
| `capturedFrom` | The VS Code version and the date |
| `variables` | Variable name to value, only those the stylesheet uses |

**Rules**: a test fails if the stylesheet uses a variable that no capture holds, so the captures cannot silently fall behind the stylesheet.

## Performance baseline

| Field | Meaning |
| --- | --- |
| `size` | `small`, `medium`, `large`, `stress-5000` |
| `nodes`, `lines` | The generated graph |
| `measure` | `drawn`, `select`, `pan`, `zoom`, `filter`, `search`, `inspect`, `check-host`, `check-panel` |
| `median`, `worst` | Milliseconds over the repeated runs |
| `limit` | From SC-007 to SC-009; none for `stress-5000` |
| `machine` | Processor, memory, operating system, browser, date, method |

**Rules**: the worst of the repeated runs is the figure held against the limit; the stress size has no limit but its figures and any editor freeze are recorded.

## Hardening report

One Markdown file, `evidence/hardening-report.md`, structured as in [contracts/hardening-report.md](contracts/hardening-report.md): the audit records, the findings and what was done about each, the measurements, the third-party components, the exceptions, the manual passes and what was not checked.

## Finding

| Field | Meaning |
| --- | --- |
| `id` | `H-001` and so on |
| `severity` | `critical`, `high`, `medium`, `low` |
| `where` | The audit record it came from |
| `what` | The gap, in plain words |
| `outcome` | `fixed (commit and test)` or `exception (risk, mitigation, owner, review date)` |

**Rules**: no `critical` or `high` finding may be left without an outcome (FR-026).
