# Data Model: Packaging, Documentation and Initial Release

No product data changes. These are the records the release work creates and checks. Each is a file in the repository or an output of the release workflow.

## ReleaseManifest

One JSON file per release candidate (`outboundlens-<version>.manifest.json`). Format: [contracts/release-manifest.md](contracts/release-manifest.md).

| Field | Meaning | Rule |
| --- | --- | --- |
| `schemaVersion` | Version of this file's format | The integer 1 |
| `version` | Package version | Equals the version in the extension's package information; below 1.0 for the first release |
| `preview` | The Preview marker | `true` for the first release |
| `revision` | Full commit id the package was built from | 40 lowercase hex characters, or `local` when written with `--allow-dirty` from a tree with uncommitted changes |
| `buildTime` | The commit's time, in UTC | ISO 8601; equals `SOURCE_DATE_EPOCH` |
| `package.name` | The package file name | `outboundlens-<version>.vsix` |
| `package.sha256` | Checksum of the whole package | 64 lowercase hex characters |
| `entries[]` | Every file in the package | Sorted by `path`; no duplicates |
| `entries[].path` | Path inside the package | Never absolute; never contains `..` or a drive letter |
| `entries[].size` | Size in bytes | Whole number, 0 or more |
| `entries[].sha256` | Checksum of the entry's content | 64 lowercase hex characters |
| `thirdParty[]` | Third-party components shipped | Each has `name`, `version`, `licence` (an SPDX expression) and `source` (`npm` or `nuget`) |

**Relationships**: the manifest describes exactly one package; the release checklist links to it as evidence.

## ChecklistItem

One row of `docs/release/release-checklist.md`.

| Field | Meaning | Rule |
| --- | --- | --- |
| `id` | `RC-001`, `RC-002`, … | Unique, in order |
| `condition` | What must be true | One sentence, plain words |
| `state` | `done` or `open` | One of the two |
| `evidence` | Link to the proof | Required when `done`; the target must exist in the repository or be a named workflow run output |
| `reason` | Why it is not done | Required when `open` |
| `owner` | Who will close it | Required when `open` |

**State rule**: a row is never `done` without evidence. The candidate is called ready only when every row is `done` or is `open` with the maintainer's recorded acceptance in `known-issues.md`.

## KnownIssue

One row of `docs/known-issues.md`.

| Field | Meaning | Rule |
| --- | --- | --- |
| `id` | `KI-001`, … | Unique |
| `area` | Where it applies | One of: analysis, graph, panel, accessibility, packaging, platform, documentation, release |
| `statement` | What is true, in plain words | States what the product does or does not do, not who is to blame |
| `effect` | What a user will notice | One sentence |
| `source` | Where it was recorded | A link to a finding, an exception, a "not verified" line or a task |
| `status` | `open`, `accepted` or `fixed` | `accepted` needs `acceptedBy` and a date |
| `next` | What would close it | Optional |

**Completeness rule**: every line of `evidence/open-items.md` is the `source` of at least one known issue, and every row of the "not checked" table of Feature 9's hardening report is quoted in one.

## OpenItem

One line of `specs/011-packaging-initial-release/evidence/open-items.md`, the register made once from the evidence of Features 0 to 9.

| Field | Meaning | Rule |
| --- | --- | --- |
| `feature` | `F0` to `F9` | One of the ten |
| `kind` | `finding`, `exception`, `not-verified` or `not-done` | One of the four |
| `text` | The item in the evidence's own words (shortened) | Quoted from the source |
| `source` | Link to the line | Must exist |
| `issue` | The `KI-` id that carries it | Required |

## DocumentationClaim

A statement in the documentation that a check binds to something in the product. It is not stored as a file of its own; the bindings live in the checks.

| Claim | Bound to | Fails when |
| --- | --- | --- |
| The list of categories | `category.schema.json` | A category is added, removed or renamed without the pages |
| The list of skipped folders | The folder list in the workspace walker | A folder is added or removed without the page |
| The test-project and generated-file rules | The rules the analyzer skips by | A rule changes without the page |
| The kinds of project | The analyzer's project kinds | A kind is added or removed without the page |
| The list of configuration file names | The file-name rules of the configuration scanner | A rule changes without the page |
| The recognised types and members, per category | The pattern catalogue | An entry is added without being named in the page |
| Links and pictures | The repository files | A link target or image is missing, or an image has no alternative text |
| The version and the Preview marker | The extension's package information | They differ, or the first release is 1.0 or later |

## SampleExpectation

What a scan of `samples/shop-demo/` must give, kept as a test snapshot (not inside the sample).

| Field | Rule |
| --- | --- |
| `applications` | 3 |
| `dependenciesByCategory` | At least one in each of HTTP/API, database, messaging, cache and storage |
| `usedByTwo` | At least 1 dependency that two applications use (not the product's **Shared** section, which holds library dependencies no application has) |
| `needsReview` | At least 1 project whose type is not shown by its settings |
| `failures` | 0 files that could not be analysed |
| `values` | Every address ends in `.invalid` or `.example`; no value matches a secret pattern except values marked as fake |

## FeedbackForm

One GitHub issue form per kind of feedback.

| Field | Rule |
| --- | --- |
| `kind` | `defect`, `limitation`, `request` or `question` |
| `labels` | The kind's label |
| required inputs | Product version, editor version, theme, steps (a question needs only the first three and the question) |
| warning | A visible text saying never to include source, secrets or internal addresses |

## Next-release list

`docs/next-release.md`: limitations and requests meant for the next release, each with the form kind it came from, a one-line statement and the version it was raised against. Seeded from the known-issues list.
