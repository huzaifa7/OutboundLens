# Documentation drift drill

Run on 2026-12-13 on Windows 11. Each mismatch was made on purpose, the check run, and the page restored.

| # | Mismatch | Check | Failing line |
| --- | --- | --- | --- |
| 1 | An `Email` row added to the categories in `docs/supported.md` | `docs-categories.test.ts` | `categories listed in docs/supported.md: expected [ 'Cache', 'Database', 'Email', …(4) ] to deeply equal [ 'Cache', 'Database', …(4) ]` |
| 2 | `vendor` removed from the skipped folders in `docs/configuration-discovery.md` | `DocumentationDriftTests` | `docs/configuration-discovery.md, skipped folders: missing from the page: vendor; not in the code:` |
| 3 | A link in `README.md` pointed at a file that does not exist | `docs-links.test.ts` | `README.md links to docs/supported-repositories.md` |

After restoring the pages, the script tests (502) and the drift tests (9) passed.

The first run of `DocumentationDriftTests`, before any page was corrected, is a fourth, unforced case: it failed naming `docs/source-discovery.md` (no list of types and members) and `docs/configuration-discovery.md` (`xunit`, `xunit.v3`, `NUnit`, `MSTest.TestFramework` missing).
