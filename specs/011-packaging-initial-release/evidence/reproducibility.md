# Reproducibility and package contents

Run on 2026-12-13 on Windows 11, on the working tree before any commit of this feature.

## No machine path in the analyzer (T019, finding R-001)

| State | OutboundLens DLLs with the user name | OutboundLens PDB files with it |
| --- | --- | --- |
| Before | 5 of 5 | 5 of 5 |
| After `PathMap` and `ContinuousIntegrationBuild` | 0 of 5 | 5 of 5 |

The PDB files are not packaged.

## Two checkouts (T028)

Copy A is the repository. Copy B is the working tree copied without `node_modules`, `dist`, `artifacts`, `bin` and `obj` to a folder at a different path, then installed with `npm ci`. Both used the same explicit `SOURCE_DATE_EPOCH` (1797113273) and `--allow-dirty`, so both manifests say `revision: local`.

`npm run release:reproduce -- A B`: `identical`, exit 0.

| File | SHA-256 (same in A and B) |
| --- | --- |
| `outboundlens-0.1.0.vsix` (4,198,369 bytes) | `e31d1b81715cdd35510dd4ea5ffccaed0d7d8ab780b7409960740495fe2111b8` |
| `outboundlens-0.1.0.manifest.json` (6,167 bytes) | `27328b178ec44eeabb69b6b72517c1f2cb2bf1e68f62dec57879f15d169e9cd9` |

On purpose failure: one string changed in `src/extension/src/analyzer/diagnostics.ts` in copy B. The command said `DIFFERENT: extension/dist/extension.js has different content`, exit 1.

Not covered: two builds on different machines or operating systems. The release-candidate workflow builds two checkouts on one Linux runner (T073).

## Package contents (T029)

`npm run package:verify`: 21 entries, 4,198,369 bytes (limit 15,728,640), nothing forbidden, no machine path. No PDB file. 19 third-party components.

| Entry | Bytes |
| --- | --- |
| `[Content_Types].xml` | 578 |
| `extension.vsixmanifest` | 3074 |
| `extension/LICENSE.txt` | 11358 |
| `extension/THIRD-PARTY-NOTICES.md` | 19737 |
| `extension/changelog.md` | 771 |
| `extension/dist/analyzer/Microsoft.CodeAnalysis.CSharp.dll` | 7098152 |
| `extension/dist/analyzer/Microsoft.CodeAnalysis.dll` | 3111208 |
| `extension/dist/analyzer/OutboundLens.Analyzer.Attribution.dll` | 96256 |
| `extension/dist/analyzer/OutboundLens.Analyzer.Configuration.dll` | 132608 |
| `extension/dist/analyzer/OutboundLens.Analyzer.Core.dll` | 218112 |
| `extension/dist/analyzer/OutboundLens.Analyzer.Source.dll` | 110592 |
| `extension/dist/analyzer/OutboundLens.Analyzer.deps.json` | 3924 |
| `extension/dist/analyzer/OutboundLens.Analyzer.dll` | 13824 |
| `extension/dist/analyzer/OutboundLens.Analyzer.runtimeconfig.json` | 478 |
| `extension/dist/extension.js` | 724381 |
| `extension/dist/webview/main.css` | 26646 |
| `extension/dist/webview/main.js` | 801744 |
| `extension/dist/webview/main.js.LEGAL.txt` | 1881 |
| `extension/media/icon.png` | 5806 |
| `extension/package.json` | 2042 |
| `extension/readme.md` | 2056 |

## The final package

The two-checkout comparison above was run before the later changes of this feature (the listing page, and read accessors in the analyzer). The final package (T069) is 4,199,204 bytes with 21 entries, `sha256 bbb6e59f34696c7ea06c1c9f80d325b168bf9b36821bdf94f911d9116988d3b3`, and passes `package:verify`. Its two-checkout comparison is the release-candidate workflow's (T073).

The icon was redrawn afterwards, on 2026-12-13. The package with the new icon is 4,205,309 bytes, `sha256 0d04bed7a9afb217254f463452b3d31baf8c66eeff4a53527c9f6edeb039e8b4`, and passes `package:verify`; the clean install was not run again for it.

## In the release workflow

[release-candidate run 49137747345](https://github.com/huzaifa7/OutboundLens/actions/runs/49137747345), 2026-12-13, commit `642bf7f524200eca6c47fd645a575344cd4fafb4`: the build job built the package from two checkouts, and the comparison passed (spec SC-003). The candidate is 4,205,357 bytes, 21 entries, 19 third-party components, `sha256 195d1361fd4fd758ad59fa2b8a73fa090764cce6e3e3727abfb856bec6b02395`; `SHA256SUMS` of the downloaded bundle verifies. This is the package to publish.
