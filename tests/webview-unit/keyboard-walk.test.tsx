import { act, cleanup, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeAll, describe, expect, it } from 'vitest';
import { installFlowStubs } from './flow-stubs.ts';
import { API, RESULTS, WEB, node } from './graph-fixture.ts';
import { renderApp, summary } from './view-fixtures.ts';

beforeAll(installFlowStubs);
afterEach(cleanup);

/** The panel with results shown in the graph view. */
function showResults() {
  const app = renderApp('graph');
  app.status({ state: 'complete', summary });
  app.results(RESULTS);
  return app;
}

const nameOf = (element: Element | null): string => {
  if (!element) return '';
  return (
    element.getAttribute('aria-label') ??
    (element as HTMLInputElement).labels?.[0]?.textContent.trim() ??
    element.textContent.trim()
  ).slice(0, 40);
};

const tabbable = (): HTMLElement[] =>
  [
    ...document.querySelectorAll<HTMLElement>(
      'a[href], button, input, select, textarea, summary, [tabindex]',
    ),
  ].filter((element) => {
    const index = element.getAttribute('tabindex');
    return index === null || Number(index) >= 0;
  });

describe('the whole panel, by keyboard alone (FR-014)', () => {
  it('can be tabbed through in a sensible order, and every tabbable thing is reached', async () => {
    const user = userEvent.setup();
    showResults();
    const expected = tabbable();
    const visited: HTMLElement[] = [];

    for (let step = 0; step < expected.length + 2; step += 1) {
      await user.tab();
      const now = document.activeElement as HTMLElement;
      if (now === document.body || visited.includes(now)) break;
      visited.push(now);
    }

    // Every element that can take focus is reached, so nothing is skipped and nothing traps focus.
    expect(visited.length).toBe(expected.length);
    for (const element of expected) expect(visited, nameOf(element)).toContain(element);

    // In the order a reader would expect: the scan, then the views, then the filters, then the graph.
    const names = visited.map(nameOf);
    const at = (name: string): number => names.indexOf(name);
    expect(at('Check analyzer')).toBeLessThan(at('Scan workspace'));
    expect(at('Scan workspace')).toBeLessThan(at('Graph'));
    expect(at('Graph')).toBeLessThan(at('List'));
    expect(at('List')).toBeLessThan(at('Search dependencies'));
    expect(at('Search dependencies')).toBeLessThan(at('Zoom in'));
    expect(at('Zoom in')).toBeLessThan(at('Fit to view'));
    expect(at('Hide legend')).toBeLessThan(
      visited.findIndex((element) => element.classList.contains('graph-node')),
    );
  });

  it('can be tabbed back through, without a trap', async () => {
    const user = userEvent.setup();
    showResults();
    const expected = tabbable().length;
    const visited = new Set<Element>();
    for (let step = 0; step < expected + 2; step += 1) {
      await user.tab({ shift: true });
      if (document.activeElement === document.body) break;
      visited.add(document.activeElement as Element);
    }
    expect(visited.size).toBe(expected);
  });

  it('starts and cancels a scan with the Enter key', async () => {
    const user = userEvent.setup();
    const app = renderApp('graph');
    await user.tab();
    await user.tab();
    expect(nameOf(document.activeElement)).toBe('Scan workspace');
    await user.keyboard('{Enter}');
    expect(app.vscode.ofType('webview/requestScan')).toHaveLength(1);

    app.status({ state: 'running' });
    await user.tab();
    expect(nameOf(document.activeElement)).toBe('Cancel');
    await user.keyboard(' ');
    expect(app.vscode.ofType('webview/cancelScan')).toHaveLength(1);
  });

  it('reads the state and the notices from text in the page, reached in reading order', () => {
    const app = showResults();
    app.status({
      state: 'complete',
      summary,
      outOfDate: true,
      resultsAt: new Date().toISOString(),
    });

    const text = document.body.textContent;
    expect(text).toContain('Scan complete');
    expect(text).toContain('may be out of date');
    // Nothing the reader needs is hidden from them.
    expect(document.querySelector('.notice')?.closest('[aria-hidden="true"]')).toBeNull();
  });

  it('switches between the graph and the list with the keyboard', async () => {
    const user = userEvent.setup();
    showResults();
    screen.getByRole('button', { name: 'List' }).focus();
    await user.keyboard('{Enter}');
    expect(screen.getByRole('button', { name: 'List' }).getAttribute('aria-pressed')).toBe('true');
    screen.getByRole('button', { name: 'Graph' }).focus();
    await user.keyboard(' ');
    expect(screen.getByRole('button', { name: 'Graph' }).getAttribute('aria-pressed')).toBe('true');
  });

  it('moves through the nodes with the arrow keys and selects one with Enter', async () => {
    const user = userEvent.setup();
    showResults();
    act(() => {
      node(API.id).focus();
    });

    await user.keyboard('{ArrowRight}');
    const moved = document.activeElement?.closest('.react-flow__node')?.getAttribute('data-id');
    expect(moved).not.toBe(API.id);
    expect(moved).toBeTruthy();

    await user.keyboard('{Enter}');
    expect(screen.getByRole('region', { name: 'Dependency inspector' })).toBeTruthy();
  });

  it('filters and searches from the keyboard', async () => {
    const user = userEvent.setup();
    showResults();
    const search = screen.getByLabelText('Search dependencies');
    await user.click(search);
    await user.keyboard('alpha');
    await waitFor(() => {
      expect(document.querySelector('.filter-indication')?.textContent).toContain('alpha');
    });

    const [first] = screen.getAllByRole('checkbox');
    first?.focus();
    await user.keyboard(' ');
    expect((first as HTMLInputElement).checked).toBe(true);

    const reset = screen.getByRole('button', { name: 'Reset search and filters' });
    reset.focus();
    await user.keyboard('{Enter}');
    expect((search as HTMLInputElement).value).toBe('');
  });

  it('opens the inspector, reads the evidence, opens a file, and returns to the panel', async () => {
    const user = userEvent.setup();
    const app = showResults();
    act(() => {
      node(WEB).focus();
    });
    await user.keyboard('{Enter}');
    const inspector = screen.getByRole('region', { name: 'Dependency inspector' });

    // The evidence is a list of buttons, each with the way to use it in a description.
    const links = [...inspector.querySelectorAll<HTMLElement>('button.link-button')];
    expect(links.length).toBeGreaterThan(0);
    const [link] = links;
    link?.focus();
    expect(
      document.getElementById(link?.getAttribute('aria-describedby') ?? '')?.textContent,
    ).toMatch(/Enter opens the file/);
    await user.keyboard('{Enter}');
    expect(app.vscode.ofType('webview/openSource').length).toBe(1);
    await user.keyboard(' ');
    expect(app.vscode.ofType('webview/openSource').length).toBe(2);

    // Back to the panel: Escape closes the inspector and focus goes somewhere named.
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('region', { name: 'Dependency inspector' })).toBeNull();
    expect(document.activeElement).not.toBe(document.body);
  });

  it('reaches the legend and the help text, which are in the page for a reader and not hidden', () => {
    showResults();
    const legend = screen.getByRole('list', { name: 'Legend' });
    expect(legend.closest('[aria-hidden="true"]')).toBeNull();
    expect(legend.textContent).toContain('Solid line');
    expect(screen.getByRole('button', { name: 'Hide legend' })).toBeTruthy();
    // The note under the graph says what a line means.
    expect(document.body.textContent).toContain('A line shows evidence found in your code');
  });
});
