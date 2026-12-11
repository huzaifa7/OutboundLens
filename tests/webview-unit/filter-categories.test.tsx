import { cleanup, fireEvent, screen, within } from '@testing-library/react';
import { afterEach, beforeAll, describe, expect, it } from 'vitest';
import { installFlowStubs } from './flow-stubs.ts';
import { DEP, filterNode, showFilterResults } from './filter-fixture.ts';

/** The five that can be turned on, and the one that cannot (FR-021). */
const NAMES: [category: string, dependency: string][] = [
  ['HTTP/API', DEP.web],
  ['Database', DEP.db],
  ['Messaging', DEP.messaging],
  ['Cache', DEP.cache],
  ['Storage', DEP.storage],
  ['Other', DEP.terms],
];

describe('categories without colour (F7, FR-021)', () => {
  beforeAll(installFlowStubs);
  afterEach(cleanup);

  it.each(NAMES)('names %s in the legend and on its node', (name, id) => {
    showFilterResults('graph');

    expect(
      within(screen.getByRole('list', { name: 'Legend' })).getAllByText(new RegExp(name)).length,
    ).toBeGreaterThan(0);
    expect(filterNode(id).textContent).toContain(name);
  });

  it.each(NAMES.slice(0, 5))('names %s as text in the filter, with its swatch hidden', (name) => {
    showFilterResults('graph');

    const label = screen.getByRole('checkbox', { name }).closest('label') as HTMLElement;

    expect(label.textContent).toContain(name);
    expect(label.querySelector('.swatch')?.getAttribute('aria-hidden')).toBe('true');
  });

  it('names Other / Unclassified as text in the option', () => {
    showFilterResults('graph');
    fireEvent.click(screen.getByRole('checkbox', { name: 'Include Other / Unclassified' }));

    expect(screen.getByText(/Unclassified: left out/)).toBeTruthy();
  });
});
