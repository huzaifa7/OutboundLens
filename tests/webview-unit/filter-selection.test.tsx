import { act, cleanup, fireEvent, screen } from '@testing-library/react';
import { afterEach, beforeAll, describe, expect, it } from 'vitest';
import { installFlowStubs } from './flow-stubs.ts';
import {
  APP,
  DEP,
  filterNode,
  filterSaves,
  nodeIds,
  RESULTS,
  showFilterResults,
} from './filter-fixture.ts';
import { noInspector } from './inspector-fixture.ts';

const CLEARED = 'Selection cleared because of the filter.';
const box = (name: string): HTMLElement => screen.getByRole('checkbox', { name });
const select = (id: string): void => {
  fireEvent.click(filterNode(id));
};
const inspector = (): HTMLElement | null =>
  screen.queryByRole('region', { name: 'Dependency inspector' });
const position = (id: string): string =>
  document.querySelector<HTMLElement>(`.react-flow__node[data-id="${id}"]`)?.style.transform ?? '';

describe('the selection when the filters change (F7, FR-011, FR-012)', () => {
  beforeAll(installFlowStubs);
  afterEach(cleanup);

  it('keeps a selected dependency that stays shown, unmoved, with its inspector', () => {
    showFilterResults('graph');
    select(DEP.db);
    const before = position(DEP.db);

    fireEvent.click(box('Database'));

    expect(inspector()).not.toBeNull();
    expect(position(DEP.db)).toBe(before);
    expect(screen.queryByText(CLEARED, { exact: false })).toBeNull();
  });

  it('clears one that is hidden, closes its inspector, and says why in the line', () => {
    const app = showFilterResults('graph');
    select(DEP.cache);

    fireEvent.click(box('Database'));

    expect(noInspector()).toBe(true);
    expect(screen.getByText(new RegExp(CLEARED))).toBeTruthy();
    expect(filterSaves(app).at(-1)).not.toHaveProperty('selectedId');
  });

  it('says why in the polite region that holds the indication', () => {
    showFilterResults('graph');
    select(DEP.cache);

    fireEvent.click(box('Database'));

    const line = screen.getByText(new RegExp(CLEARED));
    expect(line.getAttribute('aria-live')).toBe('polite');
  });

  it('stops saying so when the filters next change', () => {
    showFilterResults('graph');
    select(DEP.cache);
    fireEvent.click(box('Database'));

    fireEvent.click(box('Messaging'));

    expect(screen.queryByText(new RegExp(CLEARED))).toBeNull();
  });

  it('does not bring the selection back on a reset', () => {
    showFilterResults('graph');
    select(DEP.cache);
    fireEvent.click(box('Database'));

    fireEvent.click(screen.getByRole('button', { name: 'Reset search and filters' }));

    expect(noInspector()).toBe(true);
    expect(nodeIds()).toContain(DEP.cache);
  });

  it('keeps a selected application while a shown dependency connects to it', () => {
    showFilterResults('graph');
    select(APP.api.id);

    fireEvent.click(box('Database'));

    expect(screen.getByRole('region', { name: 'Selection' })).toBeTruthy();
    expect(screen.queryByText(new RegExp(CLEARED))).toBeNull();
  });

  it('clears a selected application that no shown dependency connects to', () => {
    showFilterResults('graph');
    select(APP.worker.id);

    fireEvent.click(box('Database'));

    expect(screen.queryByRole('region', { name: 'Selection' })).toBeNull();
    expect(screen.getByText(new RegExp(CLEARED))).toBeTruthy();
  });

  it('changes nothing when a filter hides nothing that is selected', () => {
    const app = showFilterResults('graph');
    select(DEP.db);
    const saved = filterSaves(app).length;

    fireEvent.click(box('Database'));

    expect(filterSaves(app)).toHaveLength(saved + 1);
    expect(filterSaves(app).at(-1)?.selectedId).toBe(DEP.db);
  });

  it('moves focus from the inspector to the graph', () => {
    showFilterResults('graph');
    select(DEP.cache);
    act(() => {
      screen.getByRole('button', { name: 'Close' }).focus();
    });

    fireEvent.click(box('Database'));

    expect(document.activeElement).toBe(document.querySelector('.graph-canvas'));
  });

  it('leaves focus on the filter control that was used', () => {
    showFilterResults('graph');
    select(DEP.cache);
    act(() => {
      box('Database').focus();
    });

    fireEvent.click(box('Database'));

    expect(document.activeElement).toBe(box('Database'));
  });

  it('clears a selection that new results leave hidden by the filters', () => {
    const app = showFilterResults('graph', {
      view: 'graph',
      moved: [],
      selectedId: DEP.cache,
      filters: { categories: ['cache'] },
    });
    expect(inspector()).not.toBeNull();

    app.results({
      ...RESULTS,
      reset: true,
      dependencies: RESULTS.dependencies.map((dependency) =>
        dependency.id === DEP.cache ? { ...dependency, category: 'database' as const } : dependency,
      ),
    });

    expect(noInspector()).toBe(true);
    expect(screen.getByText(new RegExp(CLEARED))).toBeTruthy();
  });
});
