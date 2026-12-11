import { act, cleanup, fireEvent, screen } from '@testing-library/react';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { installFlowStubs } from './flow-stubs.ts';
import { showFilterResults } from './filter-fixture.ts';

const search = (): HTMLElement => screen.getByRole('searchbox', { name: 'Search dependencies' });
const resets = (): HTMLElement[] =>
  screen.getAllByRole('button', { name: 'Reset search and filters' });
const box = (name: string): HTMLElement => screen.getByRole('checkbox', { name });

describe('the filter controls for the keyboard and a screen reader (F7, FR-018, FR-019)', () => {
  beforeAll(installFlowStubs);
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    cleanup();
    vi.useRealTimers();
  });

  it('names every control and exposes its state', () => {
    showFilterResults('graph');

    expect(screen.getByRole('search', { name: 'Search and filters' })).toBeTruthy();
    expect(screen.getByRole('group', { name: 'Category' })).toBeTruthy();
    for (const name of ['HTTP/API', 'Database', 'Messaging', 'Cache', 'Storage']) {
      expect(box(name).getAttribute('type')).toBe('checkbox');
    }
    expect(box('Include Other / Unclassified')).toBeTruthy();
    expect(search()).toBeTruthy();
  });

  it('is in the order search, categories, unclassified, reset, then the graph', () => {
    showFilterResults('graph');

    const order = [
      search(),
      box('HTTP/API'),
      box('Database'),
      box('Messaging'),
      box('Cache'),
      box('Storage'),
      box('Include Other / Unclassified'),
      resets()[0] as HTMLElement,
      document.querySelector('.graph-canvas') as HTMLElement,
    ];
    order.slice(1).forEach((element, index) => {
      const before = order[index] as HTMLElement;
      expect(
        before.compareDocumentPosition(element) & Node.DOCUMENT_POSITION_FOLLOWING,
      ).toBeTruthy();
    });
    expect(
      document.querySelectorAll('[tabindex]:not([tabindex="-1"]):not([tabindex="0"])'),
    ).toHaveLength(0);
  });

  it('keeps the reset present, focused and aria-disabled when it becomes unavailable', () => {
    showFilterResults('graph');
    fireEvent.click(box('Cache'));
    const [reset] = resets() as [HTMLElement];
    act(() => {
      reset.focus();
    });

    fireEvent.click(reset);

    expect(resets()[0]).toBe(reset);
    expect(document.activeElement).toBe(reset);
    expect(reset.getAttribute('aria-disabled')).toBe('true');
    expect(reset.hasAttribute('disabled')).toBe(false);
  });

  it('moves focus to the search when the reset in the empty message is used', () => {
    showFilterResults('graph');
    fireEvent.change(search(), { target: { value: 'zzz-nothing' } });
    const [, inMessage] = resets() as [HTMLElement, HTMLElement];

    fireEvent.click(inMessage);

    expect(screen.queryByText('No dependencies match.')).toBeNull();
    expect(document.activeElement).toBe(search());
  });

  it('announces the empty message when it appears', () => {
    showFilterResults('graph');

    fireEvent.change(search(), { target: { value: 'zzz-nothing' } });

    expect(screen.getByText('No dependencies match.').closest('[role="status"]')).not.toBeNull();
  });

  it('announces typing once, after the pause, and a category at once', () => {
    showFilterResults('graph');
    const line = (): string => document.querySelector('.filter-indication')?.textContent ?? '';

    fireEvent.change(search(), { target: { value: 'o' } });
    fireEvent.change(search(), { target: { value: 'or' } });
    expect(line()).toBe('Showing all 9 dependencies.');
    act(() => {
      vi.advanceTimersByTime(300);
    });
    expect(line()).toContain('Search: “or”');

    fireEvent.click(box('Database'));
    expect(line()).toContain('Category: Database');
  });

  it('never moves focus because of an announcement', () => {
    showFilterResults('graph');
    act(() => {
      search().focus();
    });

    fireEvent.change(search(), { target: { value: 'orders' } });
    act(() => {
      vi.advanceTimersByTime(1000);
    });

    expect(document.activeElement).toBe(search());
  });
});
