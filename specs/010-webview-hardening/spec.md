# Feature Specification: Webview Security, Accessibility and Performance Hardening (Feature 9)

**Feature Branch**: `010-webview-hardening`

**Created**: 2026-12-12

**Status**: Draft

**Input**: User description: "Feature 9 — Webview security, accessibility and performance hardening" (OutboundLens Product Requirements, Notion: https://app.notion.com/p/Feature-9-Webview-security-accessibility-and-performance-hardening-4308326088c281739732ecce9e8f37b2)

**Goal**: As a senior software engineer, I want the panel to meet security, accessibility and performance expectations, so that OutboundLens is safe and usable across supported VS Code environments before public release.

**Depends on**: Features 0 to 8, all delivered. The panel's content security policy, message checking, safe rendering, keyboard use, themes and graph speed were each built and tested as the features arrived. This feature does not rebuild them. It audits all of them together against the whole product, closes the gaps the audit finds, settles the final numeric limits, and leaves one test suite and one report that a release can be judged by.

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Hostile repository content cannot run or reshape the panel (Priority: P1)

A developer scans a repository they did not write. Its file names, settings keys, dependency names, addresses, evidence paths, diagnostics and even the folder name carry markup, script and look-alike text. Whatever it holds, the panel shows it as plain text, runs nothing, and keeps working. Every message between the editor side and the panel is checked on both ends; an unknown or malformed message is refused and the panel stays in a known state.

**Why this priority**: The panel shows text from places the developer does not control. A single place where that text is treated as code would turn a scan into a way to attack the developer.

**Independent Test**: Scan a fixture whose every user-visible string is a hostile one, open each view and the inspector, and confirm nothing executes, no element appears that the product did not draw, and the strings read as the plain text they are. Send a set of malformed, unknown, oversized and out-of-order messages in each direction and confirm each is refused with no effect on what is shown.

**Acceptance Scenarios**:

1. **Given** a dependency name, address, file name, evidence path, diagnostic or application name that contains markup or script, **When** it is shown in the graph, list, review view, inspector, status, notice or any spoken description, **Then** it appears as plain text, nothing in it runs, and no element is added to the page because of it.
2. **Given** an address or path that looks like a link or a script address, **When** it is shown, **Then** it is text only and activates nothing; the only ways to open anything are the product's own actions.
3. **Given** a very long, multi-line or look-alike string (long names, line breaks, direction-changing characters, zero-width characters), **When** it is shown, **Then** it does not break the layout, hide neighbouring text, or make one name look like another.
4. **Given** a message from the panel with an unknown type, a missing or extra field, a wrong type, an oversized value or an unsupported version, **When** the editor side receives it, **Then** it is refused, nothing changes, and the refusal is logged without the payload.
5. **Given** a message from the editor side with any of the same faults, **When** the panel receives it, **Then** it is refused, the panel keeps what it showed, and no half-applied state results.
6. **Given** a message that is well formed but arrives in an unexpected order or at an unexpected time (for example results for a scan that is no longer current), **When** it is received, **Then** it cannot corrupt what is shown.

---

### User Story 2 - The page itself is locked down (Priority: P1)

A reviewer inspects the panel as loaded in the editor. It carries a restrictive content policy, loads nothing from the network, runs only the product's own script, and can read only the product's own built files.

**Why this priority**: The page is the last line of defence. If hostile text ever gets past the other controls, a locked-down page limits what it can do.

**Independent Test**: Load the built panel under the same policy the editor applies and confirm there are zero policy violations in a full scan-and-browse run, that the policy has no allowance for outside addresses or unsafe script, and that the page can read nothing outside the product's built files.

**Acceptance Scenarios**:

1. **Given** the panel is built and loaded, **When** its policy is inspected, **Then** it denies everything by default, allows script only with a one-use token, allows styles, images and fonts only from the product's own files, and permits no network access, no framing, no forms and no changed base address.
2. **Given** a full scan and use of every view, **When** the editor's and page's violation reports are read, **Then** there are none.
3. **Given** the panel asks for a file, **When** the file is outside the product's built files, **Then** it is not served.
4. **Given** a change to the build or the page, **When** it needs inline script, remote script or a weaker policy to work, **Then** the change is rejected; the policy is never loosened to make something work.
5. **Given** the packaged extension, **When** its panel files are listed, **Then** they are the built files only, with no source maps or tools that are not needed to run.

---

### User Story 3 - No secret reaches anywhere it should not (Priority: P1)

A repository holds planted secrets in settings, connection strings, source, file names and diagnostics, and a malformed file in the middle of them. Whatever route a value takes, through the panel, the messages, the logs, the error text, the remembered view or a diagnostic, no secret appears.

**Why this priority**: The product reads files that routinely contain credentials. A single leak through a log line or an error message defeats the local-first promise.

**Independent Test**: Scan a fixture planted with unique canary secrets, run every workflow, including failure, cancel, retry and a change during a scan, and search everything produced (what the panel shows and holds, every message in both directions, the log, error text, diagnostics, remembered state) for the canaries and for their pieces.

**Acceptance Scenarios**:

1. **Given** a settings value, connection string, address or source literal that holds a secret, **When** it is shown, sent, logged or remembered, **Then** only its masked form appears, and no part of the secret does.
2. **Given** a failure, cancel, malformed file or unsupported file, **When** the error or diagnostic text is produced, **Then** it names the problem without quoting file contents.
3. **Given** the editor side logs a refused message, an error or an event, **When** the log is read, **Then** it holds types, reasons and counts, never payloads, search text or values.
4. **Given** the remembered view and held results, **When** their contents are inspected, **Then** they hold no secret, and nothing is written to disk.
5. **Given** the product, **When** it runs, **Then** it sends nothing about the repository or its results to any outside service.

---

### User Story 4 - Everything core can be done by keyboard and screen reader (Priority: P1)

A developer who cannot use a mouse, or who uses a screen reader, can start and cancel a scan, understand the state, move through the graph and list, filter and search, select a dependency, read its evidence, open a file, and return, always knowing where they are.

**Why this priority**: A tool that needs a mouse excludes some developers and fails a stated requirement of the constitution.

**Independent Test**: Carry out each core workflow with the keyboard alone and confirm every step is reachable, visible and named. Run an automated accessibility check over every view and state, and confirm what a screen reader is told matches what is shown.

**Acceptance Scenarios**:

1. **Given** each core workflow in FR-014, **When** it is carried out with the keyboard alone, **Then** every action is reachable, in a sensible order, without a keyboard trap, and has a visible focus mark.
2. **Given** each view and each state (empty, scanning, complete, partial, failed, cancelled, out of date, filtered to nothing), **When** it is read by an accessibility check, **Then** every control and region has a name and role, headings are in order, and no check reports a failure.
3. **Given** a state changes, **When** the change is announced, **Then** it is announced once, in words, without moving focus, and nothing is announced that is not shown.
4. **Given** the panel opens, closes, hides a view or removes something the focus was on, **When** focus would be lost, **Then** it goes to a named, sensible place.
5. **Given** the developer asks for reduced motion, **When** the panel moves anything, **Then** it does so without animation.
6. **Given** category, status and confidence are shown with colour, **When** colour is not available to the viewer, **Then** the same meaning is given by text or shape.

---

### User Story 5 - It reads well in every theme and at every size (Priority: P1)

A developer uses light, dark or either high-contrast theme, at a narrow width or with enlarged text. Every piece of text, border, focus mark and meaningful colour stays readable and no content is lost or cut off.

**Why this priority**: Themes and zoom are how developers make the editor usable for themselves. A panel that disappears in one of them is broken for those developers.

**Independent Test**: In each of the four themes, at a narrow width and at enlarged text, measure the contrast of every kind of text and mark from the styles actually applied, and check that nothing overflows or is hidden.

**Acceptance Scenarios**:

1. **Given** light, dark, high-contrast dark and high-contrast light themes, **When** contrast is measured for every kind of text, **Then** each is at least 4.5 to 1 (large text 3 to 1).
2. **Given** the same themes, **When** borders, focus marks, selected states and meaningful marks are measured, **Then** each is at least 3 to 1 against what is behind it.
3. **Given** a width of 320 pixels and text enlarged to 200 per cent, **When** every view is used, **Then** content reflows, nothing is cut off, and there is no sideways scrolling except inside the graph.
4. **Given** the editor changes theme while the panel is open, **When** the panel is shown, **Then** it follows the new theme without a reload.
5. **Given** a high-contrast theme, **When** the graph is shown, **Then** nodes, lines, selection and the legend are distinguishable without relying on fill colour.

---

### User Story 6 - It stays fast on a large repository (Priority: P2)

A developer scans a small, a medium and a large repository, the large one with a thousand dependencies. The panel appears quickly and responds to selecting, moving, zooming, filtering and searching without waiting.

**Why this priority**: Large-repository usability must not be assumed from small examples. The baseline recorded in earlier features shows large graphs well inside their provisional limits; this feature makes the limits final and keeps them from drifting.

**Independent Test**: Measure, on the reference fixtures of three sizes, the time to show the results and the time each interaction takes, record the figures with the machine they came from, and confirm each is inside its limit in SC-007 to SC-009.

**Acceptance Scenarios**:

1. **Given** results for a small, a medium and a large repository, **When** they arrive, **Then** the panel shows them within the limit for its size.
2. **Given** the large repository (1,000 dependencies), **When** the developer selects, pans, zooms, filters, searches or opens the inspector, **Then** each takes effect within the limit.
3. **Given** the same large results, **When** the message carrying them is checked on both sides, **Then** the checking takes no longer than its limit and does not hold up the editor.
4. **Given** a repository larger than the large reference (measured at 5,000 dependencies), **When** its results are shown, **Then** the editor does not freeze, the panel says plainly if it is busy, and the drawing and interaction times are recorded without a pass or fail time for the graph.
5. **Given** a later change to the panel, **When** the performance check is run, **Then** a result outside a limit fails it.

---

### User Story 7 - One security suite and one report to judge a release by (Priority: P2)

A maintainer about to release runs one command and gets a pass or a fail for the security cases (hostile content, message checking, resource loading, secret exposure), and reads one report that says what the audit found, what was fixed, what was measured and what was not checked.

**Why this priority**: Controls built across eight features are only trustworthy if they are tested together and kept that way.

**Independent Test**: Run the security suite on the current product and confirm it passes; deliberately weaken one control (for example allow a remote script) in a throwaway copy and confirm the suite fails.

**Acceptance Scenarios**:

1. **Given** the product, **When** the security suite is run, **Then** it exercises message checking in both directions, hostile content in every place text is shown, resource loading and the policy, and secret exposure, and it passes.
2. **Given** a control is weakened, **When** the suite is run, **Then** it fails and names the control.
3. **Given** the audit is complete, **When** the report is read, **Then** it lists every place untrusted text is shown and every kind of message, says for each how it is made safe and where that is tested, and lists anything not checked.
4. **Given** the suite is part of the normal checks, **When** a change is proposed, **Then** it runs with the other checks and blocks the change if it fails.

---

### Edge Cases

- Hostile strings in every field the panel shows: script and markup tags, quote-breaking text, event-handler text, script addresses, template and placeholder syntax, names that match object internals (`__proto__`, `constructor`), and the planted canary itself.
- Strings with direction-changing characters, zero-width characters, line breaks, or 10,000 characters.
- A message that is valid but huge, repeated many times quickly, or sent before the panel is ready or after it is closed.
- A repository so large that results are very large: the panel stays responsive and says when it is busy; there is no size cap on results sent from the extension to the panel.
- The panel is hidden, shown, reloaded or duplicated while a scan runs.
- High-contrast themes where fill colours are replaced by the theme's own colours.
- A search or filter string that is itself hostile, or very long.
- A folder or file whose name is identical to an editor setting key, a command name or a message type.
- Enlarged text and a narrow width at the same time.
- A hostile string inside text that is spoken aloud by a screen reader, where markup would be read as words.

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: The panel MUST apply a restrictive content policy that denies all by default, permits script only through a one-use token created for each load, permits styles, images and fonts only from the product's own files, and permits no network access, framing, form submission or changed base address.
- **FR-002**: The panel MUST load scripts, styles and assets only from the product's own built files, MUST NOT load any remote executable resource, and MUST NOT use inline script or any other means that would need the policy weakened.
- **FR-003**: The panel MUST be allowed to read only the minimum set of the product's own folders it needs; it MUST NOT be able to read the workspace or any other path.
- **FR-004**: Every message in either direction MUST be checked on receipt against an explicit definition of its shape, size and version. Unknown types, missing or extra fields, wrong types, oversized values and unsupported versions MUST be refused with no effect on what is shown or held.
- **FR-005**: A refused message MUST be logged by type and reason only, never with its payload.
- **FR-006**: A message that is well formed but stale, out of order or duplicated MUST NOT corrupt what is shown or held.
- **FR-007**: Every string that comes from a repository or the developer, including names, addresses, paths, evidence, diagnostics, labels, statuses, search and filter text and the workspace folder name, MUST be treated as untrusted and shown only as plain text, in every place it appears, including text spoken by a screen reader.
- **FR-008**: Untrusted text MUST NOT run, add elements to the page, change styles or the page's behaviour, or turn into an active link or action. Opening a file or address MUST happen only through the product's own actions, which check their targets.
- **FR-009**: Very long, multi-line, direction-changing, zero-width and look-alike strings MUST NOT break the layout, hide other text or let one name pass for another; where a string is shortened or altered for display, the full original MUST be available. The strings shortened for display are file paths, project and package names, and settings values; the full original is shown in the inspector and as the element's `title`.
- **FR-010**: Secrets MUST NOT appear, even in part, in anything shown, sent in a message, logged, written in an error or diagnostic, held in the remembered view, held results, or written to disk. Only masked forms may appear.
- **FR-011**: Error and diagnostic text MUST describe the problem without quoting file contents.
- **FR-012**: The product MUST NOT transmit repository information, results or usage to any outside service, and MUST NOT collect telemetry.
- **FR-013**: The product MUST request only the capabilities and workspace access its documented functions need.
- **FR-014**: These workflows MUST be completable with the keyboard alone, in a logical order, with no keyboard trap and a visible focus mark at every step: start a scan, cancel a scan, read the scan state and its notices, switch between the graph, list and review view, move through and select graph nodes, filter and search, open the inspector, read evidence, open a file, return to the panel, and reach the legend and help text.
- **FR-015**: Every control, region, node and state MUST have a name and role that match what is shown; headings MUST be in order; and an automated accessibility check over every view and state MUST report no failure.
- **FR-016**: A change of state MUST be announced once, in words, without moving focus; nothing may be announced that is not shown; and removing or hiding what focus was on MUST move focus to a named, sensible place.
- **FR-017**: Meaning given by colour (category, status, confidence, selection) MUST also be given by text or shape.
- **FR-018**: The panel MUST honour a request for reduced motion.
- **FR-019**: In the light, dark, high-contrast dark and high-contrast light themes, text MUST have a contrast of at least 4.5 to 1 (3 to 1 for large text, meaning 18 point or larger, or 14 point bold or larger), and borders, focus marks, selection and meaningful marks at least 3 to 1.
- **FR-020**: The panel MUST follow a theme change without a reload, and MUST reflow at a width of 320 pixels and with text enlarged to 200 per cent, with nothing cut off and no sideways scrolling outside the graph.
- **FR-021**: Final performance limits MUST be set from the recorded baseline and tested on reference fixtures of three sizes: small, medium and large (SC-007 to SC-009). Figures MUST be recorded with the machine, date and method.
- **FR-022**: Checking a large results message on both sides MUST NOT hold up the editor beyond the limit in SC-009.
- **FR-023**: A repository larger than the large reference (measured at 5,000 dependencies) MUST NOT freeze the editor, and the panel MUST say plainly if it is busy. Its drawing and interaction times are measured and recorded, with no pass or fail time for the graph. No new mode, cap or warning is added by this feature; if the figures show a real problem it is recorded as a finding for a later feature.
- **FR-024**: A security test suite MUST exercise message checking in both directions, hostile content in every place text is shown, resource loading and the policy, and secret exposure; it MUST fail when any of these controls is weakened, and it MUST run with the normal checks so that a failure blocks a change.
- **FR-025**: An audit MUST list every place untrusted text is shown and every kind of message, say for each how it is made safe and where it is tested, and be recorded in one report with the gaps found, what was done about each, and what was not checked.
- **FR-025A**: The report MUST also list the third-party components shipped in the panel, with their versions and licences, and state the result of the vulnerability checks on them; an open critical or high finding blocks release under FR-026.
- **FR-026**: Any gap the audit finds MUST be fixed in this feature or recorded as an accepted exception with its risk, mitigation, owner and review date; a critical or high-risk gap MUST NOT be left open.
- **FR-027**: Nothing in this feature MUST change what the graph shows, what a scan finds, or what the analyzer sends; the work hardens and proves the existing behaviour.
- **FR-028**: The user guide MUST state what the product protects, what it never does with repository content, how to use it by keyboard, and which environments are supported and which are not verified.
- **FR-029**: The security, accessibility and performance checks MUST pass on the declared minimum VS Code version and on the current stable version, on Windows and Linux.
- **FR-030**: macOS and the web editor are out of scope for verification in this feature; the report and the user guide MUST say they were not verified.
- **FR-031**: Before release, one manual pass with a real screen reader (for example NVDA on Windows) MUST be carried out by the maintainer, following a written script of steps and a results sheet prepared in this feature, over the workflows in FR-014 and the states in FR-015, and its results, including anything that could not be done and anything that read wrongly, MUST be recorded in the report. A failure it finds MUST be fixed or recorded as an exception under FR-026.

### Key Entities *(include if feature involves data)*

- **Audit record**: One place untrusted text is shown, or one kind of message, with how it is made safe and which test proves it.
- **Hostile fixture**: A repository whose visible strings are all hostile, and one planted with canary secrets, used by the security suite.
- **Performance baseline**: The measured times per fixture size and interaction, with machine, date and method, and the limit each must meet.
- **Hardening report**: The one record of the audit, findings, fixes, measurements, exceptions, the shipped third-party components and what was not checked.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: With a fixture whose every visible string is hostile, 100% of tested places show it as plain text, nothing executes, and no element is added to the page because of it.
- **SC-002**: Of the malformed, unknown, oversized, stale and out-of-order messages in the security suite, 100% are refused or harmless in both directions, with no change to what is shown, and none of the refusals logs a payload.
- **SC-003**: A full scan and use of every view, in each of the four themes, produces 0 content-policy violations, and the policy has no allowance for an outside address, unsafe script or a changed base.
- **SC-004**: With canary secrets planted in settings, connection strings, source, file names and diagnostics, none of them, nor any piece of them, appears in anything shown, sent, logged, held or written, across success, failure, cancel, retry and change-during-scan.
- **SC-005**: 100% of the workflows in FR-014 can be completed by keyboard alone, an automated accessibility check over every view and state reports 0 failures, and the manual screen-reader pass of FR-031 is recorded with no unresolved failure.
- **SC-006**: In all four themes, 100% of text measures at least 4.5 to 1 (large text 3 to 1) and 100% of borders, focus marks, selection and meaningful marks at least 3 to 1; at 320 pixels and 200% text no content is cut off.
- **SC-007**: On the small reference (about 20 nodes), the results appear within 1 second and each interaction responds within 100 milliseconds.
- **SC-008**: On the medium reference (200 nodes, up to 300 lines), the results appear within 2 seconds and each interaction responds within 200 milliseconds.
- **SC-009**: On the large reference (1,000 dependencies), the results appear within 2 seconds, selecting, panning, zooming, filtering, searching and opening the inspector each take effect within 500 milliseconds, and checking the results message takes no more than 200 milliseconds on each side separately, all measured on a development machine whose specification is recorded, as the longest of the repeated runs.
- **SC-010**: The security suite passes on the product and fails on each of the deliberately weakened controls (policy, message checking, safe rendering, masking), and runs with the normal checks.
- **SC-011**: The hardening report lists 100% of the places untrusted text is shown and the kinds of message, each with its test, and has no open critical or high-risk finding.
- **SC-012**: The security, accessibility and performance checks pass on the minimum and the current stable VS Code versions on Windows and Linux (FR-029).
- **SC-013**: A developer unfamiliar with the product can say from the user guide what the product protects, that it sends nothing out, and how to use it by keyboard; checked by hand in the final real-editor pass.

## Clarifications

### Session 2026-12-12

- Q: Which VS Code environments must be verified for release? → A: The declared minimum version and the current stable version, on Windows and Linux.
- Q: Is a manual screen-reader pass required for sign-off? → A: Yes, one pass with a real screen reader, for example NVDA on Windows.
- Q: What must happen for a repository far larger than the 1,000-dependency reference? → A: Measure at 5,000 dependencies and record it; no pass or fail time for the graph, the editor must not freeze and the panel must say if it is busy; no new mode is added.
- Q: Should the audit also cover third-party code shipped in the panel? → A: Yes; the report lists the shipped components with versions and licences and the vulnerability results, and an open critical or high finding blocks release.
- Q: Who carries out the manual screen-reader pass? → A: The maintainer, following a script and results sheet prepared in this feature; the results are recorded in the report and anything found is fixed.

## Constitution Check

| Principle | How this feature complies |
| --- | --- |
| I — Product integrity | No node, relationship or result changes (FR-027). The work is about how the panel is protected and used. |
| II — Evidence-based analysis | Evidence is shown as plain text and never altered; full originals stay available where display is shortened (FR-009). |
| III — Local-first privacy and security | Directly serves this principle: policy, local resources, message checking, safe rendering, masking and no transmission (FR-001 to FR-013). Controls are never weakened to pass a test (FR-002). |
| IV — Architectural discipline | Trust boundaries stay where they are; every message is checked on receipt (FR-004). No new component is added unless the audit shows a gap. |
| V — Test-first engineering | A security suite that fails when a control is weakened, plus accessibility and performance tests, are written for each requirement (FR-024). |
| VI — Quality and operational excellence | Accessibility, themes, measured performance and useful diagnostics without secrets are all measured (FR-014 to FR-023, SC-005 to SC-009). |
| VII — Specification and change governance | This specification follows the same process as Features 0 to 8. Gaps become fixes or recorded exceptions (FR-026). |

## Assumptions

- Earlier features already provide the policy, resource limits, message checking, safe rendering, masking, keyboard use and theme support. This feature audits them together, fixes gaps and makes the limits final; it does not redesign them.
- "Safe" means the three controls that the Notion requirements name together: the page policy, checking of every message and plain-text rendering of every untrusted string. Further hardening of the editor itself is out of scope.
- Accessibility is judged against the checks in this specification, based on the success criteria of WCAG 2.2 level AA that apply to this panel, plus the keyboard and theme requirements of the constitution. It does not claim a formal conformance statement.
- Contrast is measured from the styles actually applied in each of the four built-in themes; custom user themes are out of scope.
- The reference fixtures are generated: small (about 20 nodes), medium (200 nodes, up to 300 lines) and large (1,000 dependencies, about 1,020 nodes), as in Features 5 and 7. The baseline from those features (the large graph appears in about 0.2 seconds and interactions take 0.05 to 0.15 seconds) is why the final limits can be set with wide headroom for slower machines.
- A repository larger than the large reference is measured at 5,000 dependencies and documented, not given a pass-or-fail limit for the graph. The editor must not freeze (FR-023); no new mode or warning is built here.
- Telemetry is not collected, so none of this is measured outside the developer's machine.
- The supported environments are the declared minimum VS Code version (1.149) and the current stable version, on Windows and Linux, the systems the automated checks run on. macOS and the web editor are not verified in this feature, and the user guide says so (FR-028, FR-030).
- A manual pass with a real screen reader has not been done in any earlier feature, so this feature includes the first one (FR-031). The maintainer runs it; this feature prepares the script and the results sheet and acts on what it finds. Automated checks and checks of what is announced are still run, but do not replace it.
