# Contract: What the panel says about the age of the results

All text is React text. Nothing from the repository is HTML. The announcement is in the existing polite region.

| Situation | Text | Where |
|---|---|---|
| Results from the latest scan | "Results from a scan at 14:32." (with the date when not today) | With the scan status, under the scan controls |
| Results from an earlier scan, after a failure or a cancel | "Showing the results of an earlier scan, from 14:32." | In place of the present "Showing the results of an earlier scan." |
| Possibly out of date | "The workspace has changed since this scan, so these results may be out of date. Scan the workspace to refresh." | Next to the age, always visible while it is true |
| Failed or cancelled and nothing earlier | The scan state says it failed or was cancelled; no graph or list is drawn as "nothing found" | The existing panel messages |

- The notice is not a button; the existing **Scan workspace** is the refresh. Using it clears the notice when the scan finishes.
- The notice appears and disappears with the status. It is announced once per change, and never moves focus.
- Text is at least 4.5:1 and marks at least 3:1 in light, dark and both high-contrast themes. Neither is conveyed by colour alone.
