import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { FilterBar } from '../../src/webview/src/graph/FilterBar.tsx';
import { shownSet, type FilterState } from '../../src/webview/src/graph/filters.ts';
import { graph } from './filter-fixture.ts';

function show(filters: FilterState = {}, onChange = vi.fn(), onReset = vi.fn()) {
  render(
    <FilterBar
      filters={filters}
      shown={shownSet(graph(), filters)}
      onChange={onChange}
      onReset={onReset}
    />,
  );
  return { onChange, onReset };
}

const reset = (): HTMLElement => screen.getByRole('button', { name: 'Reset search and filters' });

describe('the filter bar (F7, contracts/filter-controls.md)', () => {
  afterEach(cleanup);

  it('is one search group with a Category fieldset of the five categories', () => {
    show();

    const group = screen.getByRole('search', { name: 'Search and filters' });
    const categories = within(group).getByRole('group', { name: 'Category' });
    expect(within(categories).getAllByRole('checkbox')).toHaveLength(5);
    expect(
      within(categories)
        .getAllByRole('checkbox')
        .map((box) => box.closest('label')?.textContent),
    ).toEqual(['HTTP/API', 'Database', 'Messaging', 'Cache', 'Storage']);
  });

  it('says "(none)" after a category the results have nothing of', () => {
    const data = graph();
    const trimmed = {
      ...data,
      dependencies: data.dependencies.filter((d) => d.category !== 'cache'),
    };
    render(
      <FilterBar filters={{}} shown={shownSet(trimmed, {})} onChange={vi.fn()} onReset={vi.fn()} />,
    );

    expect(screen.getByRole('checkbox', { name: 'Cache (none)' })).toBeTruthy();
    expect(screen.getByRole('checkbox', { name: 'Database' })).toBeTruthy();
  });

  it('reports a change at once, keeping the order of the legend', () => {
    const { onChange } = show({ categories: ['messaging'] });

    fireEvent.click(screen.getByRole('checkbox', { name: 'Database' }));

    expect(onChange).toHaveBeenCalledWith({ categories: ['database', 'messaging'] });
  });

  it('turns a category off again', () => {
    const { onChange } = show({ categories: ['database', 'messaging'] });

    fireEvent.click(screen.getByRole('checkbox', { name: 'Database' }));

    expect(onChange).toHaveBeenCalledWith({ categories: ['messaging'] });
  });

  it('says everything is shown while nothing is active', () => {
    show();

    expect(screen.getByText('Showing all 9 dependencies.')).toBeTruthy();
  });

  it('says how many are shown, which category, and how many applications are hidden', () => {
    show({ categories: ['database'] });

    expect(
      screen.getByText('Showing 2 of 9 dependencies. Category: Database. 2 applications hidden.'),
    ).toBeTruthy();
  });

  it('has a reset that is aria-disabled, not disabled, while nothing is active', () => {
    const { onReset } = show();

    expect(reset().getAttribute('aria-disabled')).toBe('true');
    expect(reset().hasAttribute('disabled')).toBe(false);
    fireEvent.click(reset());
    expect(onReset).not.toHaveBeenCalled();
  });

  it('resets when something is active', () => {
    const { onReset } = show({ categories: ['cache'] });

    expect(reset().getAttribute('aria-disabled')).toBe('false');
    fireEvent.click(reset());

    expect(onReset).toHaveBeenCalledTimes(1);
  });

  it('puts the indication in a polite live region', () => {
    show();

    const line = screen.getByText('Showing all 9 dependencies.');
    expect(line.getAttribute('aria-live')).toBe('polite');
  });
});

describe('the search box (F7, FR-003)', () => {
  afterEach(cleanup);

  const box = (): HTMLInputElement =>
    screen.getByRole<HTMLInputElement>('searchbox', { name: 'Search dependencies' });

  it('is a search input with room for 500 characters', () => {
    show();

    expect(box().type).toBe('search');
    expect(box().maxLength).toBe(500);
  });

  it('reports what is typed at once', () => {
    const { onChange } = show();

    fireEvent.change(box(), { target: { value: 'orders' } });

    expect(onChange).toHaveBeenCalledWith({ search: 'orders' });
  });

  it('keeps 500 characters of a paste of 600', () => {
    const { onChange } = show();

    fireEvent.change(box(), { target: { value: 'a'.repeat(600) } });

    expect(onChange).toHaveBeenCalledWith({ search: 'a'.repeat(500) });
  });

  it('shows the text as typed, in full, as plain text', () => {
    show({ search: '<script>alert(1)</script> &amp;' });

    expect(
      screen.getByText(
        /^Showing 0 of 9 dependencies\. Search: “<script>alert\(1\)<\/script> &amp;”\./,
      ),
    ).toBeTruthy();
    expect(document.querySelector('script')).toBeNull();
  });

  it('is active, so the reset works, for a search alone', () => {
    show({ search: 'x' });

    expect(reset().getAttribute('aria-disabled')).toBe('false');
  });
});

describe('the unclassified option (F7, FR-002)', () => {
  afterEach(cleanup);

  const option = (): HTMLInputElement =>
    screen.getByRole<HTMLInputElement>('checkbox', { name: 'Include Other / Unclassified' });

  it('is checked at first', () => {
    show();

    expect(option().checked).toBe(true);
  });

  it('is saved at once when it is changed', () => {
    const { onChange } = show();

    fireEvent.click(option());

    expect(onChange).toHaveBeenCalledWith({ excludeUnclassified: true });
  });

  it('is unchecked when it is on, and checking it again turns it off', () => {
    const { onChange } = show({ excludeUnclassified: true });

    expect(option().checked).toBe(false);
    fireEvent.click(option());

    expect(onChange).toHaveBeenCalledWith({ excludeUnclassified: false });
  });

  it('says "(none)" when the results hold no unclassified dependency', () => {
    const data = graph();
    const trimmed = {
      ...data,
      dependencies: data.dependencies.filter((d) => d.category !== 'other'),
    };
    render(
      <FilterBar filters={{}} shown={shownSet(trimmed, {})} onChange={vi.fn()} onReset={vi.fn()} />,
    );

    expect(
      screen.getByRole('checkbox', { name: 'Include Other / Unclassified (none)' }),
    ).toBeTruthy();
  });

  it('stays shown with its setting while a category is on, and says why it does nothing', () => {
    show({ categories: ['cache'], excludeUnclassified: true });

    expect(option().checked).toBe(false);
    expect(screen.getByText('Not shown while a category is on.')).toBeTruthy();
  });

  it('does not say that while no category is on', () => {
    show();

    expect(screen.queryByText('Not shown while a category is on.')).toBeNull();
  });

  it('says in the indication how many it left out', () => {
    show({ excludeUnclassified: true });

    expect(
      screen.getByText(
        'Showing 7 of 9 dependencies. Unclassified: left out (2 hidden). 1 application hidden.',
      ),
    ).toBeTruthy();
  });
});
