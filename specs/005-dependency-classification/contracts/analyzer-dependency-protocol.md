# Contract: Analyzer Protocol 1.4 — classified dependencies

Extends [protocol 1.3](../../004-application-attribution/contracts/analyzer-attribution-protocol.md). Request, transport, batches, order, limits, cancellation and error codes are unchanged. The major version stays `1`; the extension and analyzer ship together.

## Changes

| Record | Change |
|---|---|
| `dependencies[]` | `{ "id", "category", "product"?, "status" }`; `origin` and `unresolved` removed |
| `attributions[]` | Optional `"matchedBySettingName": true` |
| `sourceFindings[]` | `groupKey` removed |

```json
{"protocolVersion":"1.4","id":"…","batch":{"findings":[],"diagnostics":[],"dependencies":[
  {"id":"0f…","category":"database","product":"azure-sql","status":"confirmed"}]}}
{"protocolVersion":"1.4","id":"…","batch":{"findings":[],"diagnostics":[],"attributions":[
  {"applicationId":"9a…","dependencyId":"0f…","via":"own","findingIds":["31…"]},
  {"applicationId":"9a…","dependencyId":"0f…","via":"own","matchedBySettingName":true,"findingIds":["77…"]}]}}
```

The host's reference check is unchanged. `webview/openSource` is unchanged.

## Conformance

Under `src/contracts/examples/`, checked by both the TypeScript and C# suites:

- valid: a dependency with and without a product, an unresolved dependency, a matched attribution;
- invalid: a provider name as category, an unknown product, a dependency without status, `matchedBySettingName: false`.
