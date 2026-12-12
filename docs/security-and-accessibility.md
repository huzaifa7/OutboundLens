# Security and accessibility of the panel

The OutboundLens panel shows what a scan found in your repository. This page says what protects you when that text is hostile, what the panel never does with it, how to use the panel without a mouse, and where it has been checked.

## What the panel protects

The panel shows text that comes from your repository: file names, setting names, library names, addresses. Anyone who can change the repository controls that text, so the panel treats all of it as untrusted.

- **Text stays text.** Names and addresses are drawn as plain text. A name that looks like a web page, a script or a style is shown as those characters and does nothing.
- **A strict content security policy.** The panel can run only its own script, load only its own styles and images, and reach no network address. A page that tried to load something from the internet would be refused.
- **Only its own files are served.** The panel can read only the folder that holds its built files. It cannot read your source files; it asks the extension to open one, by name, and the extension looks the file up itself.
- **Every message is checked, both ways.** The panel and the extension each check every message they receive against the agreed shape, the allowed list of message types and the protocol version. A message from the panel larger than 1 MiB is refused before it is read. Refused messages are logged by reason only, never by content.
- **Nothing is sent anywhere.** A scan runs on your machine. The panel makes no network request, and the checks below fail if it ever tries one.

## What the panel never does with repository content

- It never writes repository text, a secret or a path to a log, to the panel's saved state, or to disk. Secrets in your configuration (passwords, keys, connection strings) are masked by the analyzer before the panel sees them.
- It never runs, opens or follows anything found in a scan. The one link the panel draws is the graph library's own attribution link; it points at a fixed address and nothing is sent unless you click it.
- It never uses a script, an event handler or a style taken from the text it shows.

## Using the panel by keyboard

Everything can be done without a mouse.

| To                                  | Do                                                                                                                                        |
| ----------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------- |
| Move between controls               | **Tab** and **Shift+Tab**. The order is: check the analyzer, scan, the views, the search and filters, the graph controls, then the graph. |
| Press a button, or open a group     | **Enter** or **Space**                                                                                                                    |
| Start or cancel a scan              | Tab to **Scan workspace** or **Cancel**, then **Enter** or **Space**                                                                      |
| Move between graph nodes            | **Arrow keys** once a node has focus                                                                                                      |
| Open the inspector for a dependency | **Enter** on its node                                                                                                                     |
| Close the inspector                 | **Escape**; focus returns to the node you opened it from                                                                                  |
| Search and filter                   | Tab to **Search dependencies** and type; the panel says how many dependencies match                                                       |
| Zoom and fit                        | The **Zoom in**, **Zoom out** and **Fit to view** buttons                                                                                 |
| Hide or show the legend             | **Hide legend** and **Show legend**                                                                                                       |

Every control that can take focus shows a visible mark when it has it, in every theme.

## Screen readers

The panel has one main region and one top heading, and its parts have names. Changes are announced without moving focus: the analyzer check, the progress and end of a scan, how many dependencies match a search, and what the inspector is showing. Graph nodes are read with their name, kind and connections, and the legend is plain text.

No results from a real screen reader are recorded yet. The panel was walked through in a real VS Code with a script that reads the accessibility tree (names, roles, states and announcements), and a step-by-step script for a person with a screen reader is in the evidence folder; the maintainer marked that pass complete without step results, so what a screen reader actually says has not been confirmed. See the [hardening report](../specs/010-webview-hardening/evidence/hardening-report.md). No particular screen reader or version has been tried.

## Themes, text size and motion

- **Colours follow your theme.** Light, dark, high contrast dark and high contrast light were checked: text is at least 4.5 to 1 against what is behind it (3 to 1 for large text), and borders, lines and focus marks at least 3 to 1.
- **High contrast and forced colours.** Nodes, lines, the selected node and the legend stay distinguishable by border, line style and words, not colour alone. A dashed line means a dependency found only indirectly.
- **Narrow panel and large text.** At 320 pixels wide and with text at 200%, nothing outside the graph runs off the edge.
- **Less motion.** If your system asks for reduced motion, the panel uses no animation or transition.

## Where this has been checked

| Environment                 | State                                                                                                                               |
| --------------------------- | ----------------------------------------------------------------------------------------------------------------------------------- |
| VS Code 1.149 (the minimum) | Checked by the automated editor tests on Linux and Windows, and by a script that drives a real editor on Windows in all four themes |
| The current stable VS Code  | Checked by the automated editor tests on Linux and Windows, and by a script that drives a real editor on Windows in all four themes |
| macOS                       | **Not verified**                                                                                                                    |
| VS Code for the Web         | **Not verified**; the extension needs a local analyzer process, which the web editor cannot start                                   |

## Reporting a problem

Report a security problem privately, as described in [SECURITY.md](../SECURITY.md). Report an accessibility problem as an ordinary issue; say the screen reader, theme and VS Code version.

## Where the evidence is

The [hardening report](../specs/010-webview-hardening/evidence/hardening-report.md) lists every message and every place text is shown, how each is made safe and which test proves it, the problems found and what was done, the figures for speed, and the third-party code the panel ships. [ADR 0010](adr/0010-webview-hardening.md) records why it is built this way.
