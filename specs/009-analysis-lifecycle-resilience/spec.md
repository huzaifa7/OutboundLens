# Feature Specification: Analysis Lifecycle, Refresh and Resilience (Feature 8)

**Feature Branch**: `009-analysis-lifecycle-resilience`

**Created**: 2026-12-12

**Status**: Draft

**Input**: User description: "Feature 8 — Analysis lifecycle, refresh and resilience" (OutboundLens Product Requirements, Notion: https://app.notion.com/p/Feature-8-Analysis-lifecycle-refresh-and-resilience-4308326088c281879b83de815b3e2bc5)

**Goal**: As a senior software engineer, I want repository analysis to provide clear progress, cancellation and recovery behaviour, so that scanning remains predictable and safe during normal development work.

**Depends on**: Features 1 to 7, all delivered. Scanning with progress, cancellation, partial results and "earlier results" already exist from Feature 1 onwards; this feature settles the refresh policy, closes the gaps in what the developer is told about how current the results are, and proves the lifecycle safe and recoverable with automated tests.

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Know whether what I am looking at is current (Priority: P1)

A developer scans, keeps working, and comes back to the graph. The view tells them when the results were produced and, when it is known that the workspace has changed since, that the results may be out of date. If a refresh fails or is cancelled, the earlier results stay but are plainly labelled as earlier, never passed off as current and never replaced by an empty graph.

**Why this priority**: A dependency map that is quietly out of date is worse than none. Trust in the result is the point of the product.

**Independent Test**: Scan a fixture, change a file in it, and confirm the view says the results may be out of date. Then make a refresh fail and another be cancelled, and confirm the earlier results remain, are labelled as earlier, and say when they were produced.

**Acceptance Scenarios**:

1. **Given** a scan has finished, **When** the results are shown, **Then** the view says when they were produced.
2. **Given** results are shown, **When** a file in the scanned workspace is changed, created, moved or deleted, **Then** the view says that the results may be out of date, without starting a scan.
3. **Given** results are marked possibly out of date, **When** a refresh finishes successfully, **Then** the mark is removed and the new time is shown.
4. **Given** earlier valid results are shown, **When** a refresh fails, **Then** the earlier results stay, are labelled as the results of an earlier scan with the time they were produced, and the failure is stated with its reason.
5. **Given** earlier valid results are shown, **When** a refresh is cancelled, **Then** the earlier results stay and are labelled as earlier.
6. **Given** a refresh fails or is cancelled and nothing earlier exists, **When** the view is shown, **Then** it says so, and does not present an empty graph as a finding that there are no dependencies.
7. **Given** results are possibly out of date, **When** the developer looks at them, **Then** nothing about the results themselves changes: they are not hidden, removed or altered.

---

### User Story 2 - Refresh on my terms (Priority: P1)

A developer starts a scan or a refresh from a clear command or button, sees progress and status while it runs, and can start again after a failure. Asking for a scan while one is running joins it rather than starting a second.

**Why this priority**: Manual, explicit control makes the lifecycle predictable. It is the documented policy this feature settles.

**Independent Test**: Start a scan, watch progress, ask for another while it runs, let it finish, then make one fail and start again, and confirm each outcome and that the second request never produced a second scan.

**Acceptance Scenarios**:

1. **Given** a workspace is open, **When** the developer starts a scan or refresh, **Then** progress and status feedback are shown until it ends.
2. **Given** a scan is running, **When** the developer asks for another, **Then** the running one continues, no second scan starts, and the status stays accurate.
3. **Given** a previous scan failed, **When** the developer starts a scan again, **Then** a new scan starts and can succeed.
4. **Given** a scan ends, **When** the outcome is shown, **Then** the status says whether it completed, finished with problems, was cancelled or failed, in words and not by colour alone.
5. **Given** the documented refresh policy, **When** a developer reads the user guide, **Then** it says when a scan happens, when it does not, and what the developer must do to refresh.

---

### User Story 3 - Cancel safely (Priority: P1)

A developer stops a scan that is taking too long. The scan stops promptly, nothing is left running in the background, and the view says what it now shows.

**Why this priority**: Without a safe way out, a long scan on a large repository is a trap.

**Independent Test**: Start a scan of a large fixture, cancel at several points, and confirm each time that it stops within the time allowed, leaves no background process, and the view shows what was kept.

**Acceptance Scenarios**:

1. **Given** a scan is running, **When** the developer cancels, **Then** the scan stops within a few seconds and the view says it was cancelled.
2. **Given** a scan was cancelled and no earlier results existed, **When** the view is shown, **Then** it shows what was found before the scan stopped and says that this is incomplete.
3. **Given** a scan was cancelled and earlier results existed, **When** the view is shown, **Then** the earlier results are shown, labelled as earlier, and the partial new findings are discarded.
4. **Given** a scan was cancelled, **When** the developer starts another, **Then** it starts normally and is not affected by the cancelled one.
5. **Given** the editor is closed or the workspace is closed during a scan, **When** it ends, **Then** no analysis process is left running.

---

### User Story 4 - Keep working while it scans (Priority: P1)

A developer keeps editing, typing and switching files while a scan runs on a large repository, and the editor stays responsive throughout.

**Why this priority**: A scan that freezes the editor will not be used on real repositories.

**Independent Test**: Run a scan of a large fixture while measuring how long the editor takes to answer, and confirm it stays within the limit throughout.

**Acceptance Scenarios**:

1. **Given** a scan is running on a large repository, **When** the developer uses the editor, **Then** it stays responsive, with no pause longer than the limit in the success criteria.
2. **Given** a scan is running, **When** results arrive in batches, **Then** the view updates without the editor stopping.

---

### User Story 5 - Survive changes, bad input and partial failure (Priority: P2)

Files are changed, moved or deleted while the lifecycle runs, and some input is malformed or unsupported. The scan handles it safely, reports what it could not read, and still returns what it could.

**Why this priority**: Real repositories change under a scan and always contain files the analysis cannot read. Safe behaviour there is what makes the rest trustworthy.

**Independent Test**: Delete, move and corrupt files during and between scans, and confirm the scan finishes or fails safely, with diagnostics naming what was skipped, and never crashes or hangs.

**Acceptance Scenarios**:

1. **Given** a file is deleted or moved while a scan reads it, **When** the scan continues, **Then** it reports the file as unreadable and carries on with the rest.
2. **Given** a file is malformed or unsupported, **When** the scan completes, **Then** a diagnostic names it and says why, and the other results are returned and marked as possibly incomplete.
3. **Given** evidence shown in the inspector belongs to a file that has since been deleted or moved, **When** the developer opens it, **Then** they are told the file is gone and offered a refresh, instead of an error.
4. **Given** the analysis process stops unexpectedly, **When** the scan was running, **Then** the scan is reported as failed with a reason, earlier results are kept and labelled, and a new scan can be started.
5. **Given** a scan makes no progress for too long or takes too long overall, **When** the limit is reached, **Then** it is stopped and reported as failed with a reason.

### Edge Cases

- A refresh is asked for during a refresh → joins the running one (US2).
- The window closes, or the workspace folder is removed, during a scan → the scan stops, nothing is left running, and removing the last folder clears the results as it does today (US3).
- A folder is added to or removed from a multi-root workspace while results are shown → the results are kept and marked as possibly out of date, including those from a folder that has been removed; nothing is dropped until a refresh finishes or the last folder is closed (FR-024).
- A relevant change happens while a scan is running → the results of that scan are marked possibly out of date when it ends (FR-025).
- A build runs, or tools write into excluded folders → no notice (FR-025).
- Many files change at once, for example a branch switch → one "may be out of date" notice, not one per file, and no repeated scans.
- The workspace changes after the results are marked out of date → nothing further changes; the mark stays until a refresh finishes.
- A file changes and is changed back → the notice may stay; it is a warning that results may be out of date, not a claim that they are.
- A scan finishes with no files found → it says so, and does not say the repository has no dependencies as if it were a finding (existing behaviour).
- A scan is cancelled the instant it finishes → the final status is whichever came first, never both.
- A refresh fails with nothing earlier to show → the view says there are no results because the scan failed, not that nothing was found.
- Results from an earlier scan are shown and filters or a selection were in use → the filters are kept and the selection is cleared if its node is no longer there, as in Feature 7.
- The analysis tool needed to scan is missing or not allowed to run → the scan fails with a reason the developer can act on, and can be retried after fixing it.

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: The developer MUST be able to start a scan or a refresh explicitly, from a command and from the panel, and every scan and refresh MUST show progress and status feedback from its start to its end. Progress MUST name the stage and, where one is known, a count, and MUST change whenever the scan reports progress.
- **FR-002**: The refresh policy for the MVP is manual with a notice: a scan happens only when the developer asks for one, and after the workspace changes the view says that the results may be out of date. This policy MUST be written in the user guide.
- **FR-003**: The product MUST NOT start a scan the developer did not ask for. A workspace change only produces the out-of-date notice.
- **FR-004**: Asking for a scan while one is running MUST join the running scan and MUST NOT start a second.
- **FR-005**: Every ended scan MUST state its outcome as one of: complete, finished with problems, cancelled, failed. The state MUST be given in words, and announced politely to assistive technology.
- **FR-006**: The view MUST state when the results shown were produced.
- **FR-007**: When results are shown that do not come from the latest requested scan, because it failed or was cancelled, the view MUST say they are the results of an earlier scan and when that scan was. They MUST NOT be removed, and MUST NOT be replaced by an empty result. While a refresh is running, the earlier results MUST stay shown and be labelled as earlier until it ends.
- **FR-008**: When a refresh fails or is cancelled and no earlier results exist, the view MUST say that no results are available and why, and MUST NOT present an empty graph or an empty list as a finding that nothing was found.
- **FR-009**: Starting a scan after a failed or cancelled one MUST work, and MUST NOT be affected by the earlier one's state.
- **FR-010**: Scanning MUST NOT block the editor: while a scan runs, the editor MUST answer within the limit in SC-003.
- **FR-011**: The developer MUST be able to cancel a running scan. Cancelling MUST stop the analysis within the time in SC-004 and MUST leave no analysis process running.
- **FR-012**: A cancelled scan with no earlier results MUST keep what it had found and say that it is incomplete. A cancelled scan with earlier results MUST keep the earlier results and discard the new, partial findings.
- **FR-013**: Closing the window, closing the workspace or turning the extension off during a scan MUST stop the analysis and leave no process running.
- **FR-014**: A file that is changed, moved or deleted while a scan reads it MUST NOT stop the scan or the editor. The scan MUST report the file as unreadable and carry on.
- **FR-015**: Malformed and unsupported files MUST each produce a diagnostic that names the file and says why it was not used. The scan MUST return the results it could and state that they may be incomplete.
- **FR-016**: If the analysis process stops unexpectedly or cannot start, the scan MUST be reported as failed with a reason the developer can act on, earlier results MUST be kept and labelled, and a new scan MUST be possible.
- **FR-017**: A scan that makes no progress for the time in SC-005, or runs longer than the overall limit there, MUST be stopped and reported as failed with that reason.
- **FR-018**: Opening evidence from a file that has been deleted or moved since the scan MUST tell the developer so and offer a refresh, and MUST NOT show a raw error.
- **FR-019**: Analysis MUST stay local. Repository source and configuration MUST NOT be sent to any external service, and nothing about a scan, a failure or a change in the workspace may be sent anywhere.
- **FR-020**: Diagnostics, paths and messages shown or logged for scan problems MUST NOT contain secret values. Any value MUST be masked as elsewhere in the product.
- **FR-021**: The status, the age of the results, the out-of-date notice and the earlier-results label MUST be usable with a keyboard and a screen reader, MUST NOT rely on colour alone, and MUST meet the contrast ratios of Feature 7. When the status and the notice change together they MUST be announced in one polite announcement.
- **FR-022**: Automated tests MUST cover, with the results stated: cancellation at several points, a file changed, moved or deleted during a scan, malformed input, partial failure, the analysis process stopping unexpectedly, a stalled scan, and a retry after each failure.
- **FR-023**: The extension and the analyzer MUST remain compatible with each other as they are, unless this feature's plan states and justifies a change to the protocol between them.
- **FR-024**: Adding a folder to, or removing a folder from, the workspace while results are shown MUST mark the results as possibly out of date and MUST NOT remove or change them. A finished refresh MUST replace them.
- **FR-025**: A change counts toward the out-of-date notice only if it is to a file of a kind the scan reads and in a place the scan does not exclude, by the same rules the scan uses. Changes to build output, vendor and generated files MUST NOT produce the notice. Files that Git ignores are scanned, so a change to one does count. Files marked as generated only by a comment inside them, and configuration files the scan reads only when they hold settings, cannot be told by path, so a change to one may or may not give the notice; the user guide MUST say so.

- **FR-026**: A panel that is closed and opened again while results are held MUST show the same time and the same out-of-date notice.

- **FR-027**: Watching for changes MUST NOT slow the editor: the limit in SC-003 MUST hold while idle and while thousands of files change at once, as in a branch switch.

### Key Entities *(include if feature involves data)*

- **Scan outcome**: How the latest requested scan ended: complete, finished with problems, cancelled or failed, with a reason where it did not complete.
- **Results age**: When the results shown were produced, and whether they come from the latest requested scan or an earlier one.
- **Out-of-date mark**: Whether the workspace is known to have changed since the results were produced. It says the results may be out of date; it never alters them.
- **Diagnostic**: A statement that a file or a step could not be used, naming it and the reason, with no secret values (as in Features 1 to 4).

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: After any scan outcome, 100% of tested cases show a state in words that matches what happened, and no case shows an empty result as a finding when the scan failed or was cancelled.
- **SC-002**: After a failed or cancelled refresh with earlier results, 100% of tested cases keep the earlier results, label them as earlier with their time, and allow a new scan.
- **SC-003**: While a scan of a large test repository runs, the editor never takes longer than 200 ms to answer, measured as the longest delay in the editor's own event handling over the whole scan, beyond a baseline taken just before it, on the large fixture named in the Assumptions.
- **SC-004**: After cancelling, the scan stops, and no analysis process remains, within 3 seconds in 100% of tested cases, including cancellation at the start, in the middle and just before the end.
- **SC-005**: A scan that shows no progress for 30 seconds, or runs longer than 10 minutes in total, is stopped and reported as failed.
- **SC-006**: In every tested case where a file is deleted, moved, malformed or unsupported, the scan ends with a stated outcome, never hangs or crashes, and names each file it could not use.
- **SC-007**: After a change to a file the scan reads, the out-of-date notice appears within 5 seconds in 100% of tested cases, and starts no scan.
- **SC-008**: Every state introduced here meets text contrast of 4.5:1 and border, focus and mark contrast of 3:1 in light, dark and both high-contrast themes, and is announced to a screen reader once per change.
- **SC-009**: A planted secret in a fixture never appears in any diagnostic, status, notice or log produced by a failed, cancelled or partial scan.
- **SC-010**: The user guide states the refresh policy, and a developer unfamiliar with the product can say, from the guide alone, when a scan happens and how to refresh.

## Clarifications

### Session 2026-12-12

- Q: What is the MVP refresh policy? → A: Manual, with a notice that results may be out of date after workspace changes; no automatic scans.
- Q: What happens to results from a folder removed from a multi-root workspace? → A: They are kept and marked possibly out of date until a refresh finishes.
- Q: Which workspace changes make results show as possibly out of date? → A: Only changes to files the scan reads (configuration, C# source and project files), excluding the places the scan already leaves out (build output and vendor folders, and generated code). Files that Git ignores are scanned, so a change to one counts.

## Constitution Check

| Principle | How this feature complies |
| --- | --- |
| I — Product integrity | No node or relationship types change. Status, age and out-of-date notices are about the results, not part of the graph. |
| II — Evidence-based analysis | Malformed and unsupported inputs produce diagnostics and partial results, never a terminated scan (FR-014 to FR-016). Results are never altered by a notice. |
| III — Local-first privacy and security | Analysis stays local; nothing about scans or workspace changes is sent anywhere; diagnostics carry no secret values (FR-019, FR-020). |
| IV — Architectural discipline | The analysis stays out of process and the editor stays responsive. Any change to the protocol between the extension and the analyzer must be stated and justified in the plan (FR-023). |
| V — Test-first engineering | The lifecycle is covered by automated tests of cancellation, change, malformed input, partial failure and retry (FR-022). |
| VI — Quality and operational excellence | Responsiveness, cancellation time, stall limits and accessibility are measurable (SC-003 to SC-008). |
| VII — Specification and change governance | This specification follows the same process as Features 0 to 7. |

## Assumptions

- Scanning with progress, cancellation, partial results, earlier-results labelling, a stall limit and an overall limit already exist from Features 1 to 7. This feature closes the gaps and proves the behaviour; it does not rebuild it.
- Results are kept in memory only, as today, and are lost when the window is reloaded. Nothing about them is stored.
- A scan covers all folders of the workspace together, as today.
- Asking for a scan while one runs joining it is the existing behaviour and is kept.
- The stall limit of 30 seconds and the overall limit of 10 minutes are the existing values and are kept unless testing shows they need changing; the validation evidence records how long real scans of the large fixture take against them.
- "Large repository" for responsiveness means a generated fixture of 50 projects with 25 C# files each (1,350 files), which the analysis takes roughly 10 seconds to read, long enough to cancel at several points; the plan builds it.
- Telemetry is not collected, so nothing about scans is measured outside the developer's machine.
