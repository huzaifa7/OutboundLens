import { cleanup, fireEvent, screen } from '@testing-library/react';
import { afterEach, beforeAll, describe, expect, it } from 'vitest';
import { installFlowStubs } from './flow-stubs.ts';
import { renderApp } from './view-fixtures.ts';
import {
  APP,
  DEP,
  filterSaves,
  nodeIds,
  RESULTS,
  showFilterResults,
  showResults,
} from './filter-fixture.ts';

const transform = (id: string): string =>
  document.querySelector<HTMLElement>(`.react-flow__node[data-id="${id}"]`)?.style.transform ?? '';
const box = (name: string): HTMLElement => screen.getByRole('checkbox', { name });
const edges = (): number => document.querySelectorAll('.react-flow__edge').length;

describe('the graph with filters (F7)', () => {
  beforeAll(installFlowStubs);
  afterEach(cleanup);

  it('is given every node and line while nothing is active', () => {
    showFilterResults('graph');

    expect(nodeIds()).toHaveLength(12);
    expect(edges()).toBe(8);
  });

  it('is given only the shown nodes and the lines between them', () => {
    showFilterResults('graph');

    fireEvent.click(box('Database'));

    expect(nodeIds().sort()).toEqual([APP.api.id, DEP.db, DEP.shared].sort());
    expect(edges()).toBe(1);
  });

  it('leaves every shown node where it is without a filter', () => {
    showFilterResults('graph');
    const before = transform(DEP.db);

    fireEvent.click(box('Database'));

    expect(transform(DEP.db)).toBe(before);
  });

  it('keeps the place of a moved node while it is hidden, and has it again after the reset', () => {
    showFilterResults('graph', {
      view: 'graph',
      moved: [{ id: DEP.cache, x: 900, y: 300 }],
    });
    expect(transform(DEP.cache)).toContain('900px');

    fireEvent.click(box('Database'));
    expect(nodeIds()).not.toContain(DEP.cache);
    fireEvent.click(screen.getByRole('button', { name: 'Reset search and filters' }));

    expect(transform(DEP.cache)).toContain('900px');
  });

  it('only saves the view when the filters change, never a scan or an open', () => {
    const app = showFilterResults('graph');

    fireEvent.click(box('Cache'));

    expect(filterSaves(app).at(-1)?.filters).toEqual({ categories: ['cache'] });
    expect(app.vscode.ofType('webview/requestScan')).toEqual([]);
    expect(app.vscode.ofType('webview/openSource')).toEqual([]);
  });

  it('says nothing matches, with a reset, when nothing is shown', () => {
    const app = renderApp('graph');
    showResults(app, {
      ...RESULTS,
      dependencies: RESULTS.dependencies.filter(({ id }) => id !== DEP.cache),
      attributions: RESULTS.attributions.filter(({ dependencyId }) => dependencyId !== DEP.cache),
    });

    fireEvent.click(box('Cache (none)'));

    expect(screen.getByText('No dependencies match.')).toBeTruthy();
    const [, inMessage] = screen.getAllByRole<HTMLButtonElement>('button', {
      name: 'Reset search and filters',
    });
    if (inMessage) fireEvent.click(inMessage);
    expect(screen.queryByText('No dependencies match.')).toBeNull();
    expect(nodeIds()).toHaveLength(11);
  });

  it('lists only the categories that are shown in the legend', () => {
    showFilterResults('graph');

    fireEvent.click(box('Database'));

    const legend = screen.getByRole('list', { name: 'Legend' });
    expect(legend.textContent).toContain('Database');
    expect(legend.textContent).not.toContain('Messaging');
    expect(legend.textContent).not.toContain('Cache');
  });
});
