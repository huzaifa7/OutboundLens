# Contract: Release manifest

Written by `scripts/release-manifest.ts` for each release candidate, kept with the package, and read by `scripts/release-check.ts` and by anyone auditing a published package against its source.

## File

Name: `outboundlens-<version>.manifest.json`. UTF-8, no byte-order mark, two-space indent, a final newline, keys in the order below, `entries` and `thirdParty` sorted (by `path`, and by `source` then `name`).

```json
{
  "schemaVersion": 1,
  "version": "0.1.0",
  "preview": true,
  "revision": "6b0911a76bfc650975715bda3ae0000000000000",
  "buildTime": "2026-12-12T15:04:05Z",
  "package": { "name": "outboundlens-0.1.0.vsix", "sha256": "…64 hex…" },
  "entries": [
    { "path": "extension/dist/extension.js", "size": 724233, "sha256": "…64 hex…" }
  ],
  "thirdParty": [
    { "name": "Microsoft.CodeAnalysis.CSharp", "version": "x.y.z", "licence": "MIT", "source": "nuget" }
  ]
}
```

The field rules are in [data-model.md](../data-model.md#releasemanifest).

## Behaviour

| Rule | Check |
| --- | --- |
| The same revision gives the same file, byte for byte | The release workflow writes it from both builds and compares |
| `entries` lists every file in the package, and only those | Compared with the package's own listing |
| Every `entries[].sha256` matches the content in the package | Recomputed from the package |
| No `path` is absolute, holds `..`, a drive letter or a machine or user name | Pattern check on every path and on the text of every `*.json`, `*.js`, `*.md`, `*.dll` entry (see below) |
| `version` and `preview` match the extension's package information | Compared |
| Every shipped NuGet and npm component appears in `thirdParty` with a licence | Compared with the analyzer's dependency list and the panel's legal file |

## Machine-path check

For every entry the check searches the bytes for: a drive-letter path (`[A-Za-z]:\\`), a home-folder path (`/home/`, `/Users/`), the build user's name taken from the environment, and the checkout folder. A match fails and names the entry. Entries that are known to carry such text legitimately (none are expected) can be listed in `scripts/package-verify.ts` with a reason; the list starts empty.

## Size

The package file is at most 15 MB (15,728,640 bytes). The manifest records its size; `package-verify.ts` fails above the limit.

## Exit codes

`release-manifest.ts`: 0 written, 1 a rule above failed, 2 the package or its inputs are missing. `release-check.ts`: 0 all consistent, 1 a mismatch (the message names the file and both values), 2 an input is missing.
