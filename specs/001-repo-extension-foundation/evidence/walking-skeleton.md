# Walking-skeleton checks (T090, quickstart.md §4)

- **Date:** 2026-12-08
- **VS Code:** 1.149.1 (stable), Windows 11, with all other extensions disabled
- **Build:** branch `f0-polish`, taken from `main` at `48d8d05`, plus the focus fix below

## How the checks were run

The checks ran in a real VS Code window with the extension under development, using a one-off script that was not committed. The script did the setup steps through VS Code commands:

- switching the colour theme;
- setting `outboundLens.dotnetPath`;
- opening the panel.

Every interaction with the panel itself used real operating-system keystrokes (`SendKeys`), with no mouse:

- **Tab** moves focus into the panel and onto **Check analyzer**.
- **Enter** presses it.
- A second **Enter**, with no Tab, confirms that the button still has focus after the check.

A full-window screenshot was taken after each step.

## Results

| Check                                       | Result                                                                                                                                                         | Screenshots                                                                                                                          |
| ------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------ |
| Light theme (Default Light Modern)          | Pass. Readable; the focus ring is visible; Tab then Enter gives "Analyzer connected (placeholder) v0.1.0"; a second Enter checks again.                         | [focused](walking-skeleton/light-2-focused.png), [result](walking-skeleton/light-3-result.png)                                       |
| Dark theme (Default Dark Modern)            | Pass, as above.                                                                                                                                                | [focused](walking-skeleton/dark-2-focused.png), [result](walking-skeleton/dark-3-result.png)                                         |
| High contrast (Default High Contrast)       | Pass. The theme's orange focus border and the button outline are clear.                                                                                        | [focused](walking-skeleton/high-contrast-dark-2-focused.png), [result](walking-skeleton/high-contrast-dark-3-result.png)             |
| High contrast light                         | Pass, as above.                                                                                                                                                | [focused](walking-skeleton/high-contrast-light-2-focused.png), [result](walking-skeleton/high-contrast-light-3-result.png)           |
| `dotnetPath` set to a path that does not exist | Pass. The panel shows the actionable `analyzer.runtime_not_found` message (install .NET 10 or set `outboundLens.dotnetPath`) and does not echo the path. VS Code also shows a matching error notification. The extension stays active. | [failure](walking-skeleton/dotnetpath-failure.png)                                                                                   |

Output channel: the run produced 59 lines, all structured events carrying metadata only. Neither the planted canary secret nor the missing `dotnetPath` value appears in it.

## Found and fixed during these checks

- **Keyboard focus was lost after a check.** The button was `disabled` while the check ran, and a disabled button drops focus out of the panel. That forced a keyboard user to press Tab again before every check. The button now uses `aria-disabled` and ignores presses while a check runs, so it keeps focus. A regression test is in `tests/webview-unit/App.test.tsx`.
- **quickstart.md §4 didn't match the delivered UI, so it now does:**
  - The initial status reads "Analyzer not checked yet.", not "Webview connected".
  - The success text has no ", protocol 1.0" suffix.
  - The host/Webview ping runs only from the test harnesses, so the Output channel lists the events that actually appear.

## Noted here, fixed in T094

- The host's `analyzer.health` log entry reported a single `runtime` field holding the highest .NET runtime the locator found (11.0.0 on this machine). The analyzer itself ran on 10.0.15, because roll-forward picks the lowest compatible major version. The entry now logs both values, as `highestRuntimeFound` and `analyzerRuntime`, with a unit test in `tests/extension-unit/analyzer-client.test.ts`.
