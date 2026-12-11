import { describe, expect, it } from 'vitest';
import type { ScanStatusPayload, ScanSummary } from '@outboundlens/contracts';
import { panelState, type Found } from '../../src/webview/src/graph/panel-state.ts';
import { summary } from './view-fixtures.ts';

const NOTHING: Found = { applications: 0, dependencies: 0, ungrouped: false };
const GRAPH: Found = { applications: 1, dependencies: 2, ungrouped: false };
const UNGROUPED: Found = { ...NOTHING, ungrouped: true };

const empty: ScanSummary = {
  ...summary,
  configFilesFound: 0,
  sourceFilesFound: 0,
  projectFilesFound: 0,
};
const done = (
  state: 'complete' | 'partial',
  over: Partial<ScanSummary> = {},
): ScanStatusPayload => ({ state, summary: { ...summary, projectFilesFound: 1, ...over, state } });

describe('what the graph view says', () => {
  it.each<[string, ScanStatusPayload, Found, ReturnType<typeof panelState>]>([
    ['before any scan', { state: 'idle' }, NOTHING, { message: 'not_scanned', graph: false }],
    ['with no folder', { state: 'no_workspace' }, NOTHING, { message: 'no_folder', graph: false }],
    ['during a first scan', { state: 'running' }, NOTHING, { message: 'scanning', graph: false }],
    ['while scanning again', { state: 'running' }, GRAPH, { graph: true }],
    [
      'for a repository it does not support',
      { state: 'complete', summary: empty },
      NOTHING,
      { message: 'unsupported', graph: false },
    ],
    [
      'when results cannot be grouped',
      done('complete'),
      UNGROUPED,
      { message: 'ungrouped', graph: false, seeList: true },
    ],
    [
      'when nothing is found',
      done('complete'),
      NOTHING,
      { message: 'nothing_found', graph: false },
    ],
    ['with a graph', done('complete'), GRAPH, { graph: true }],
    [
      'with no applications',
      done('complete'),
      { ...GRAPH, applications: 0 },
      { graph: true, note: 'no_applications' },
    ],
    [
      'with no dependencies',
      done('complete'),
      { ...GRAPH, dependencies: 0 },
      { graph: true, note: 'no_dependencies' },
    ],
    ['after a partial scan', done('partial'), GRAPH, { graph: true, incomplete: true }],
    [
      'after a partial scan that found nothing',
      done('partial'),
      NOTHING,
      { message: 'nothing_found', graph: false, incomplete: true },
    ],
    ['after a failed scan', { state: 'failed' }, NOTHING, { message: 'failed', graph: false }],
    ['after a failed re-scan', { state: 'failed' }, GRAPH, { message: 'failed', graph: true }],
    [
      'after a cancelled scan',
      { state: 'cancelled' },
      GRAPH,
      { message: 'cancelled', graph: true },
    ],
    [
      'after a cancelled scan with results it cannot group',
      { state: 'cancelled' },
      UNGROUPED,
      { message: 'cancelled', graph: false, seeList: true },
    ],
  ])('%s', (_, status, found, expected) => {
    expect(panelState(status, found)).toEqual(expected);
  });

  it('prefers a graph to saying the repository is unsupported', () => {
    expect(panelState({ state: 'complete', summary: empty }, GRAPH)).toEqual({ graph: true });
  });

  it('prefers unsupported to ungrouped', () => {
    expect(panelState({ state: 'complete', summary: empty }, UNGROUPED).message).toBe(
      'unsupported',
    );
  });

  it.each(['configFilesFound', 'sourceFilesFound', 'projectFilesFound'] as const)(
    'does not call a repository unsupported when %s is not zero',
    (count) => {
      const status = { state: 'complete' as const, summary: { ...empty, [count]: 1 } };

      expect(panelState(status, NOTHING).message).toBe('nothing_found');
    },
  );

  it('does not call it unsupported when the analyzer did not count project files', () => {
    const unknown: ScanSummary = { ...empty };
    delete unknown.projectFilesFound;

    expect(panelState({ state: 'complete', summary: unknown }, NOTHING).message).toBe(
      'nothing_found',
    );
  });

  it('never calls a partial scan unsupported', () => {
    const status = { state: 'partial' as const, summary: { ...empty, state: 'partial' as const } };

    expect(panelState(status, NOTHING).message).toBe('nothing_found');
  });
});
