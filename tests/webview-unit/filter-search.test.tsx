import { act, cleanup, fireEvent, screen } from '@testing-library/react';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { installFlowStubs } from './flow-stubs.ts';
import { DEP, filterSaves, nodeIds, showFilterResults } from './filter-fixture.ts';

const search = (): HTMLInputElement =>
  screen.getByRole<HTMLInputElement>('searchbox', { name: 'Search dependencies' });
const type = (text: string): void => {
  fireEvent.change(search(), { target: { value: text } });
};

describe('typing in the search (F7, FR-016, FR-019)', () => {
  beforeAll(installFlowStubs);
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    cleanup();
    vi.useRealTimers();
  });

  it('shows the result at once, and saves once, 300 ms after the last character', () => {
    const app = showFilterResults('graph');

    type('o');
    type('or');
    type('orders');
    expect(nodeIds()).toContain(DEP.db);
    expect(nodeIds()).not.toContain(DEP.web);
    expect(filterSaves(app)).toEqual([]);

    act(() => {
      vi.advanceTimersByTime(299);
    });
    expect(filterSaves(app)).toEqual([]);
    act(() => {
      vi.advanceTimersByTime(1);
    });
    expect(filterSaves(app)).toHaveLength(1);
    expect(filterSaves(app)[0]?.filters).toEqual({ search: 'orders' });
  });

  it('restarts the wait with each character', () => {
    const app = showFilterResults('graph');

    type('o');
    act(() => {
      vi.advanceTimersByTime(250);
    });
    type('or');
    act(() => {
      vi.advanceTimersByTime(250);
    });

    expect(filterSaves(app)).toEqual([]);
  });

  it('sends a category change at once, with the text typed so far', () => {
    const app = showFilterResults('graph');

    type('db');
    fireEvent.click(screen.getByRole('checkbox', { name: 'Database' }));

    expect(filterSaves(app)).toHaveLength(1);
    expect(filterSaves(app)[0]?.filters).toEqual({ categories: ['database'], search: 'db' });
    act(() => {
      vi.advanceTimersByTime(1000);
    });
    expect(filterSaves(app)).toHaveLength(1);
  });

  it('announces the result after the pause, not key by key', () => {
    showFilterResults('graph');

    type('orders');
    expect(screen.getByText('Showing all 9 dependencies.')).toBeTruthy();
    act(() => {
      vi.advanceTimersByTime(300);
    });

    expect(screen.getByText(/^Showing 2 of 9 dependencies\. Search: “orders”\./)).toBeTruthy();
  });

  it('fills the box and filters the graph and the list from a saved search', () => {
    showFilterResults('graph', { view: 'graph', moved: [], filters: { search: 'orders' } });

    expect(search().value).toBe('orders');
    expect(nodeIds()).toContain(DEP.db);
    expect(nodeIds()).not.toContain(DEP.messaging);
    fireEvent.click(screen.getByRole('button', { name: 'List' }));
    expect(document.body.textContent).toContain('orders-db.invalid/Orders');
    expect(document.body.textContent).not.toContain('bus.example.invalid');
  });

  it('says nothing matches for a search that finds nothing, and offers the reset', () => {
    showFilterResults('graph');

    type('zzz-no-such-thing');

    expect(screen.getByText('No dependencies match.')).toBeTruthy();
    expect(screen.getAllByRole('button', { name: 'Reset search and filters' })).toHaveLength(2);
  });
});
