import { cleanup, fireEvent, screen } from '@testing-library/react';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { installFlowStubs } from './flow-stubs.ts';
import { button, DB, node, RESULTS } from './graph-fixture.ts';
import { renderApp, summary } from './view-fixtures.ts';

const scrolled = vi.fn<(this: Element) => void>();

/** What was scrolled to the top of the panel, each time. */
const targets = (): (string | null)[] =>
  scrolled.mock.contexts.map((element) => element.getAttribute('aria-label'));

describe('when results arrive', () => {
  beforeAll(installFlowStubs);
  beforeEach(() => {
    scrolled.mockClear();
    Element.prototype.scrollIntoView = scrolled;
  });
  afterEach(cleanup);

  it('scrolls the graph into view once a scan finishes', () => {
    const app = renderApp('graph');
    app.status({ state: 'running' });
    app.results(RESULTS);

    expect(targets()).toEqual([]);

    app.status({ state: 'complete', summary });

    expect(targets()).toEqual(['View']);
  });

  it('does so for a scan that had problems too', () => {
    const app = renderApp('graph');
    app.results(RESULTS);
    app.status({ state: 'partial', summary });

    expect(targets()).toEqual(['View']);
  });

  it('leaves the page where it is while the graph is being used', () => {
    const app = renderApp('graph');
    app.results(RESULTS);
    app.status({ state: 'complete', summary });
    scrolled.mockClear();

    fireEvent.click(node(DB));
    fireEvent.click(button('List'));
    fireEvent.click(button('Graph'));

    expect(targets()).not.toContain('View');
  });

  it('does it again after the next scan', () => {
    const app = renderApp('graph');
    app.results(RESULTS);
    app.status({ state: 'complete', summary });
    app.status({ state: 'running', showingEarlierResults: true });
    app.status({ state: 'complete', summary });

    expect(targets()).toEqual(['View', 'View']);
  });

  it.each(['cancelled', 'failed'] as const)('does not scroll when a scan is %s', (state) => {
    const app = renderApp('graph');
    app.status({ state: 'running' });
    app.results(RESULTS);
    app.status({ state });

    expect(targets()).toEqual([]);
  });

  it('does not scroll when there is no graph to show', () => {
    const app = renderApp('graph');
    app.status({ state: 'complete', summary });

    expect(screen.getByTestId('graph-state')).toBeDefined();
    expect(targets()).toEqual([]);
  });

  it('does not scroll while the list is showing', () => {
    const app = renderApp('list');
    app.results(RESULTS);
    app.status({ state: 'complete', summary });

    expect(targets()).toEqual([]);
  });
});
