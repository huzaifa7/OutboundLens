# Contract: Release documents

The shapes of the files the release is judged by, so a script can read them and a person can edit them.

## docs/release/release-checklist.md

```markdown
# Release checklist

Version: 0.1.0

| ID | Condition | State | Evidence | Reason | Owner |
| --- | --- | --- | --- | --- | --- |
| RC-001 | The package installs into a clean profile on every supported combination | done | [clean-install result](…) | | |
| RC-009 | A Marketplace publisher named in the package exists and is owned by the maintainer | open | | Cannot be seen from the repository | maintainer |
```

- The line `Version: <semver>` is required and must equal the package version.
- `State` is `done` or `open`. `done` needs an `Evidence` link whose target exists. `open` needs `Reason` and `Owner`.
- Minimum rows (one each): package contents, reproducibility, clean install, core workflows in the clean install, missing runtime message, documentation checks, network and data-flow inspection, diagnostic output free of secrets, security and dependency checks (no critical or high finding open), third-party list, version consistency, known issues reviewed, sample and pictures, issue forms present, private vulnerability reporting switched on, repository public, publisher exists, the publishing steps written. The security row may be `done` with an open critical or high finding only when an exception records its risk, mitigation, owner and review date.

## docs/known-issues.md

```markdown
# Known issues

Version: 0.1.0

| ID | Area | What is true | What you will notice | Source | Status |
| --- | --- | --- | --- | --- | --- |
| KI-001 | accessibility | No real screen reader has been used on the panel… | … | [report](…) | open |
```

- A seventh column, `Next` (what would close it), is allowed and may be empty.
- The page says where the product cannot run (Restricted Mode, virtual workspaces, VS Code for the Web) and that a check cannot find an item nobody recorded.
- `Version` as above. `Status` is `open`, `accepted` or `fixed`; an `accepted` row ends its Status cell with `by <name>, <date>`.
- Wording is for users: it says what the product does, never "we did not get to it".
- Every `Source` link target must exist.

## specs/011-packaging-initial-release/evidence/open-items.md

Three parts, under the headings `## Files read` and `## Open items`. First, a list of every evidence file read, one per line, as a path from the repository root. Every row of a "Not checked" table of a hardening report in that list is quoted by a line. Second, one line per open item of Features 0 to 9: `- F9 not-verified: macOS — [source](…) → KI-004`; the check requires every line to name a `KI-` id that exists. Third, a sign-off line: `Signed complete: <name>, <date>`. The file states that a check cannot find an item nobody recorded.

## docs/next-release.md

A table `| Kind | Statement | Raised against | Link |`, where `Kind` is `limitation` or `request`. No other column is required. Seeded from the known-issues list.

## CHANGELOG.md

Keep-a-Changelog layout. The first entry heading is `## [<version>] - <date>`; the version must equal the package version and the date must not be in the future. The release's entry says it is an early release.

## .github/ISSUE_TEMPLATE/

`config.yml` sets `blank_issues_enabled: false` and has a contact link to the repository's private vulnerability reporting address. One form each: `defect.yml`, `limitation.yml`, `request.yml`, `question.yml`. Each form has a `labels` entry of its kind, a markdown block warning never to include source, secrets or internal addresses, and required inputs for the product version, editor version and theme (and for steps, except in the question form).
