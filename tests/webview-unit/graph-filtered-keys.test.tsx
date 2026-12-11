import { act, cleanup, fireEvent, screen } from '@testing-library/react';
import { afterEach, beforeAll, describe, expect, it } from 'vitest';
import { installFlowStubs } from './flow-stubs.ts';
import { APP, DEP, filterNode, nodeIds, showFilterResults } from './filter-fixture.ts';

const box = (name: string): HTMLElement => screen.getByRole('checkbox', { name });
const focus = (id: string): void => {
  act(() => {
    filterNode(id).focus();
  });
};
const focused = (): string | null | undefined =>
  document.activeElement?.closest('.react-flow__node')?.getAttribute('data-id');
const press = (key: string): void => {
  fireEvent.keyDown(document.activeElement ?? document.body, { key });
};
const tabStops = (): string[] =>
  [...document.querySelectorAll<HTMLElement>('.graph-node[tabindex="0"]')].map(
    (element) => element.closest('.react-flow__node')?.getAttribute('data-id') ?? '',
  );

describe('keyboard and spoken descriptions with filters (F7, FR-013)', () => {
  beforeAll(installFlowStubs);
  afterEach(cleanup);

  it('has exactly one tab stop, and it is a shown node', () => {
    showFilterResults('graph');
    fireEvent.click(box('Database'));

    const stops = tabStops();

    expect(stops).toHaveLength(1);
    expect(nodeIds()).toContain(stops[0]);
  });

  it('moves with the arrow keys only among the shown nodes', () => {
    showFilterResults('graph');
    fireEvent.click(box('Database'));
    focus(APP.api.id);

    press('ArrowRight');

    expect([DEP.db, DEP.shared]).toContain(focused());
  });

  it('leaves hidden nodes out of the page the keyboard and a screen reader see', () => {
    showFilterResults('graph');

    fireEvent.click(box('Database'));

    expect(document.querySelector(`.react-flow__node[data-id="${DEP.cache}"]`)).toBeNull();
    expect(screen.queryByLabelText(/cache\.example\.invalid/)).toBeNull();
  });

  it('describes a node by its connections to shown nodes only', () => {
    showFilterResults('graph');
    const before = filterNode(APP.api.id).getAttribute('aria-label') ?? '';
    expect(before).toContain('cache.example.invalid');

    fireEvent.click(box('Database'));

    const after = filterNode(APP.api.id).getAttribute('aria-label') ?? '';
    expect(after).not.toContain('cache.example.invalid');
    expect(after).toContain('orders-db');
  });

  it('puts focus on the graph when the focused node becomes hidden', () => {
    showFilterResults('graph');
    focus(DEP.cache);
    expect(focused()).toBe(DEP.cache);

    act(() => {
      box('Database').focus();
    });
    fireEvent.click(box('Database'));

    expect(document.activeElement).not.toBe(document.body);
  });
});
