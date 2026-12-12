# Scanning, refreshing and what the panel tells you about it

OutboundLens scans only when you ask. It never starts a scan by itself, and nothing about a scan leaves your machine.

## When a scan happens

| You do                                                                         | What happens                                                                                                                                          |
| ------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------- |
| Run **OutboundLens: Scan workspace**, or press **Scan workspace** in the panel | A scan of every open folder starts, with progress and a **Cancel** button.                                                                            |
| Ask for a scan while one is running                                            | The running scan carries on. No second scan starts.                                                                                                   |
| Change, add, move or delete files                                              | Nothing is scanned. If the scan reads the file, the panel says the results may be out of date.                                                        |
| Add a folder to the workspace, or remove one                                   | Nothing is scanned. The results stay, and the panel says they may be out of date.                                                                     |
| Delete or move a whole folder                                                  | Nothing is scanned. If the results point at files in that folder, the panel says they may be out of date. A folder the results do not use is ignored. |
| Close the window, or turn the extension off, during a scan                     | The scan stops and no analysis process is left running.                                                                                               |

To refresh, scan again. That is the only way to bring the results up to date.

## How a scan ends

The panel says in words how the last scan ended:

- **Scan complete**: everything it could read was read.
- **Scan finished with problems**: some files could not be read or understood. Each is listed under Problems with the reason, and the results may be incomplete.
- **Scan cancelled**: you stopped it. What it found before it stopped is shown and said to be incomplete, unless you had earlier results, in which case those stay.
- **Scan failed**: the analysis could not run or stopped, or a scan made no progress for 30 seconds or ran for more than 10 minutes. The reason is given, with what to do about it.

After any of these you can scan again straight away.

## Earlier results, and when they are from

The panel says when the results shown were produced: "Results from a scan at 14:32." It adds the date when the scan was on another day.

If a new scan fails or is cancelled and you had results from before, those stay, and the panel says so: "Showing the results of an earlier scan, from 14:32." They are never removed or replaced by an empty graph. If there are no earlier results, the panel says there are none because the scan did not finish, and does not show an empty graph as if nothing had been found.

## "The results may be out of date"

After the workspace changes, the panel says: "The workspace has changed since this scan, so these results may be out of date. Scan the workspace to refresh." The results themselves are not changed or hidden. The notice goes when a scan finishes.

A change counts when it is to a file the scan reads, in a place the scan does not leave out:

- **Counts**: `appsettings*.json`, `web*.config`, `app*.config`, C# files (`.cs`), project files (`.csproj`, `.fsproj`, `.vbproj`) and `Directory.Build.props`. A file that Git ignores is scanned, so a change to one counts too.
- **Does not count**: anything under `bin`, `obj`, `publish`, `artifacts`, `TestResults`, `node_modules`, `packages`, `vendor`, `.git`, `.vs`, `.vscode` or `.idea`, and generated source (`.g.cs`, `.g.i.cs`, `.generated.cs`, `.designer.cs`).
- **Many files at once**, such as switching branch, give one notice, not one per file.

The notice is a warning, not a claim. Two limits to know:

- A source file marked as generated only by a comment inside it, and a `.config` or `.xml` file the scan reads only when it holds settings, cannot be told apart by name. Changing one may or may not give the notice.
- The notice may stay after a file is changed and changed back.

## Cancelling

**Cancel** stops the analysis within a few seconds and leaves nothing running. You can scan again at once.

## If the file behind a result has gone

Opening the code behind a result tells you if the file has changed since the scan ("the line may no longer be right") or is no longer there ("This file is no longer available. Scan the workspace again."), and offers a scan when none is running.

## Keeping working

The scan runs in a separate process, so the editor stays responsive while it reads a large repository.

## Using it without a mouse

The scan state, the time of the results and the notice are plain text. They are announced politely, once when they change, and they never move focus. None depends on colour alone.
