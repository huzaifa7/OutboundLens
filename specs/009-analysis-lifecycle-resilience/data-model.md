# Data Model: Analysis Lifecycle, Refresh and Resilience

**Date**: 2026-12-12. Held in the extension host's memory only, with the results it describes. Nothing is stored or sent to the analyzer. See [plan.md](plan.md).

## Scan outcome

Already in the scan status (`state`): `idle`, `running`, `complete`, `partial`, `cancelled`, `failed`, `no_workspace`. Unchanged. `showingEarlierResults` stays.

## Results age (`resultsAt`)

| Field | Meaning | Rules |
|---|---|---|
| `resultsAt` | When the results now shown were produced | ISO 8601 date-time in UTC. Absent when there are no results. Set when a scan replaces the held results; unchanged when a failed or cancelled scan keeps earlier ones |

## Out-of-date mark (`outOfDate`)

| Field | Meaning | Rules |
|---|---|---|
| `outOfDate` | The workspace is known to have changed since the results were produced | Only ever `true` when present. Set by a relevant file change, a relevant change seen during a scan, or a folder being added or removed. Cleared when a scan replaces the results. Never alters the results |

## Relevant change

A path in a workspace folder that passes the [change filter](research.md#r3--which-changes-count). It is reduced to yes or no where it arrives; the path is neither kept nor logged.

## State changes

```text
no results ──scan completes──▶ results (resultsAt = now, outOfDate clear)
results ──relevant change──▶ results, outOfDate
results/outOfDate ──scan completes──▶ results (resultsAt = now, clear; set again if a change was seen during the scan)
results/outOfDate ──scan fails or is cancelled──▶ same results, same resultsAt, outOfDate kept, labelled earlier
results ──folder added or removed──▶ outOfDate
results ──last folder removed──▶ no_workspace, results cleared
```
