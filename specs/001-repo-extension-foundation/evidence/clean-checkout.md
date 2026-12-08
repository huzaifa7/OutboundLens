# Clean-checkout validation (T088, SC-005)

Procedure: quickstart.md §3, run in a fresh clone with empty npm and NuGet caches. Budget: 30 minutes per OS.

## Windows

- **Date:** 2026-12-08
- **Commit:** `8cbc6f7` on `f0-dev-setup`, cloned fresh from the local repository
- **Machine:** Windows 11 Home 10.0.26200, 16 logical cores, 16 GB RAM
- **Toolchain:** Node 24.3.0, .NET SDK 10.0.404
- **Caches:** `npm_config_cache` and `NUGET_PACKAGES` pointed at new empty folders

| Step                                                  | Exit | Seconds |
| ----------------------------------------------------- | ---: | ------: |
| clone                                                 |    0 |       1 |
| `npm run setup` (npm ci plus locked NuGet restore)    |    0 |      14 |
| `npm run build`                                       |    0 |       5 |
| `npm run check`                                       |    0 |      20 |
| `npm test` (all suites, including both editor suites) |    0 |      87 |
| `npm run package`                                     |    0 |       2 |
| `npm run package:verify`                              |    0 |       1 |
| **Total**                                             |      | **130** |

Test output:

| Suite                 | Result                                                                                   |
| --------------------- | ---------------------------------------------------------------------------------------- |
| scripts-unit          | 238 passed, 1 expected fail (the `it.fails` guard that T094 flips)                       |
| extension-unit        | 191 passed                                                                               |
| webview-unit          | 15 passed                                                                                |
| analyzer-unit         | 52 succeeded                                                                             |
| analyzer-integration  | 5 succeeded                                                                              |
| extension-integration | 3 passing; `[SC-011] analyzer round-trip: 186 ms`                                         |
| extension-e2e         | 5 passing; `[SC-011] activation: 55 ms`                                                  |

Package verification: `PASS outboundlens-0.1.0.vsix: 15 entries, required content present, nothing forbidden`. Both `artifacts/outboundlens-0.1.0.vsix` and `src/extension/dist/analyzer/OutboundLens.Analyzer.dll` exist afterwards.

**Result: pass.** 130 s against the 30-minute budget.

## Linux

Pending. No Linux machine is available locally, so the Linux run uses the manually dispatched `.github/workflows/clean-checkout.yml` on `ubuntu-latest` (4 cores, 16 GB) once it is on `main`.
