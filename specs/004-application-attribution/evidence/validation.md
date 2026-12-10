# Validation: application dependency attribution

## Automated checks

Run on 2026-12-10, Windows 11, Node 24.3.0, .NET SDK 10.0.404, on branch `004-application-attribution` with uncommitted changes.

| Command | Result |
|---|---|
| `npm run check` | Passed (Prettier, `dotnet format`, ESLint, TypeScript, contract freshness) |
| `npm run build` | Passed |
| `npm test` | Passed |
| `npm run package` | Passed: `outboundlens-0.1.0.vsix`, 23 files, 4.03 MB (4,222,660 bytes) |
| `npm run package:verify` | Passed |
| `dotnet format src/analyzer/OutboundLens.Analyzer.slnx --verify-no-changes` | Passed |

| Test suite | Passed |
|---|---|
| Scripts unit | 267 |
| Extension unit | 346 |
| Webview unit | 120 |
| Analyzer unit | 1170 |
| Analyzer integration | 45 |
| Extension integration (VS Code) | 6 |
| End to end (VS Code) | 6 |

Logged activation time: 80 ms (limit 500 ms). Analyzer round trip: 229 ms.

CI has not run: nothing has been pushed.

## Found during implementation

A project file nested very deeply (100,000 levels, under the 5 MB limit) stalled the analyzer for more than 60 s, because conditions are looked for in every enclosing element. Project files nested more than 64 levels are now treated as unreadable, the limit configuration files already have. Rule 1 in [attribution-rules.md](../contracts/attribution-rules.md) records this.

## By hand (T070)

Performed on 2026-12-10 by Claude at the maintainer's request, on the steps under "By hand" in [quickstart.md](../quickstart.md). The extension ran from source in VS Code 1.150.0 with an empty profile and no other extensions, on `tests/fixtures/attribution`. It was launched with the launch configuration's arguments (not with F5) and driven through the DevTools protocol, with screenshots inspected.

| Check | Result |
|---|---|
| 1. Applications are listed with their types; libraries, tests and tools are not | Passed: 7 applications (2 console, 2 desktop, 1 web, 1 worker service, 1 Azure Functions); no library, test or tool listed |
| 2. An application shows its dependencies, and a library dependency says "Through …" | Passed: Shop.Api shows 6, two of them through Shop.Billing and Shop.Transport |
| 3. Selecting a source location opens that line | Passed: opened `libs/Shop.Transport/TransportClient.cs` at line 12 |
| 4. Shared, unattributed and needs-review entries each give a reason | Passed: 1 shared, 10 unattributed and 8 needing review, each with a reason; 1 problem for the deliberately unreadable project |
| 5. Keyboard access, in light, dark and high-contrast themes | Passed: all 54 controls reached with Tab and disclosures opened with Enter (Space also toggles). Text, tags, links and the focus outline were visible in Dark Modern, Light Modern, High Contrast and High Contrast Light |

Not covered: a screen reader.
