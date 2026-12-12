# Contract: the hardening report

One Markdown file, `specs/010-webview-hardening/evidence/hardening-report.md`, written from the suite's inventory and the recorded measurements (spec FR-025, FR-025A, FR-026, SC-011). A maintainer decides a release from it.

## Required sections, in order

1. **Verdict.** One line each for security, accessibility, performance and third-party code: pass, pass with exceptions, or fail, with the date and the commit it was run on.
2. **Scope.** The environments covered (VS Code 1.149 and the current stable version on Windows and Linux) and the ones not verified (macOS, the web editor), as in FR-030.
3. **Audit.** A table of every audit record: id, what it carries, who controls it, how it is made safe, which test proves it, and anything not checked.
4. **Findings.** Each finding with severity, where it came from, what it was, and its outcome (fixed with the commit and test, or an exception with risk, mitigation, owner and review date). No critical or high finding without an outcome.
5. **Messages.** The limits in effect in each direction, and the count of mutants refused (all).
6. **Weakening drill.** Each weakened control and the test that failed, as in the security-suite contract.
7. **Accessibility.** The structural and keyboard checks (what ran, what failed and was fixed), the contrast and reflow figures per theme from the browser run, the real-VS-Code check, and the manual screen-reader pass: the setup, each step's result, anything that read wrongly, and what was fixed.
8. **Performance.** The baseline table (data model), with the machine, date and method; the limits; the stress run at 5,000 dependencies and whether the editor froze.
9. **Third-party code.** The table from `scripts/third-party.ts` (name, version, licence), and the result of `npm audit --omit=dev --audit-level=high`.
10. **Not checked.** Every gap that remains, each with its reason, such as environments outside scope and any step of the screen-reader script that could not be done.

## Rules

- The report contains no repository content, no path from a scan, and no canary value; hostile strings are named by the corpus entry, not quoted in full.
- A number appears with the machine and method it came from.
- A claim of "tested" names the test.
- It is the one place to look: the user guide and the ADR link to it and do not repeat it.
