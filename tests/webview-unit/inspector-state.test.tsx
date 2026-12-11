import { act, cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeAll, describe, expect, it } from 'vitest';
import { validateWebviewMessage } from '@outboundlens/contracts';
import { installFlowStubs } from './flow-stubs.ts';
import { button, DB, node, RESULTS, saves, showGraph, WEB } from './graph-fixture.ts';
import { evidenceItems, inspector, noInspector, text } from './inspector-fixture.ts';
import { attribution, setting, summary } from './view-fixtures.ts';

const SECOND = '4'.repeat(32);
/** The database with a second entry, so there is evidence to keep and evidence to lose. */
const TWO = {
  ...RESULTS,
  findings: [
    ...RESULTS.findings,
    setting({ id: SECOND, label: 'beta.invalid', location: { filePath: 'z.json', line: 2 } }),
  ],
  attributions: [...RESULTS.attributions.slice(0, 2), attribution(DB, [DB, SECOND])],
};

function open() {
  const app = showGraph();
  app.results(TWO);
  fireEvent.click(node(DB));
  return app;
}

const scroll = (to: number): void => {
  inspector().scrollTop = to;
  fireEvent.scroll(inspector());
};

const focus = (element: Element | null | undefined): void => {
  if (!element) throw new Error('nothing to focus');
  act(() => {
    (element as HTMLElement).focus();
  });
};

const item = (findingId: string): HTMLElement | null =>
  inspector().querySelector<HTMLElement>(`li[data-finding-id="${findingId}"]`);

const focusedItem = (): string | null | undefined =>
  document.activeElement?.closest('li[data-finding-id]')?.getAttribute('data-finding-id');

describe('what the inspector remembers', () => {
  beforeAll(installFlowStubs);
  afterEach(cleanup);

  it('saves how far it is scrolled, in a message the host accepts', async () => {
    const app = open();

    scroll(40);
    scroll(120);

    await waitFor(() => {
      expect(saves(app).at(-1)?.inspectorScroll).toBe(120);
    });
    expect(saves(app).filter((s) => s.inspectorScroll !== undefined)).toHaveLength(1);
    expect(app.vscode.ofType('webview/saveGraphView').every((m) => validateWebviewMessage(m))).toBe(
      true,
    );
  });

  it('is where it was after the view is reopened', () => {
    showGraph({ view: 'graph', selectedId: DB, moved: [], inspectorScroll: 120 });

    expect(inspector().scrollTop).toBe(120);
  });

  it('is where it was after a visit to the list, even straight after scrolling', () => {
    const app = open();
    scroll(90);

    fireEvent.click(button('Show in list'));
    fireEvent.click(button('Graph'));

    expect(inspector().scrollTop).toBe(90);
    expect(saves(app).at(-1)).toMatchObject({ selectedId: DB, inspectorScroll: 90 });
  });

  it('starts at the top for another dependency', async () => {
    const app = open();
    scroll(90);
    await waitFor(() => {
      expect(saves(app).at(-1)?.inspectorScroll).toBe(90);
    });

    fireEvent.click(node(WEB));

    expect(saves(app).at(-1)).not.toHaveProperty('inspectorScroll');
    expect(inspector().scrollTop).toBe(0);
  });
});

describe('the inspector when new results arrive', () => {
  beforeAll(installFlowStubs);
  afterEach(cleanup);

  it('shows the new results for the same dependency', () => {
    const app = open();
    expect(evidenceItems()).toHaveLength(2);

    app.results(RESULTS);
    app.status({ state: 'complete', summary });

    expect(evidenceItems()).toHaveLength(1);
    expect(text(inspector())).toContain('beta.invalid');
  });

  it('keeps focus on the same piece of evidence', () => {
    const app = open();
    focus(item(SECOND));

    app.results({ ...TWO, findings: [...TWO.findings].reverse() });

    expect(focusedItem()).toBe(SECOND);
  });

  it('keeps focus on it when it has moved to another section', () => {
    const app = open();
    focus(item(SECOND));

    app.results({
      ...TWO,
      attributions: RESULTS.attributions,
      unassigned: [
        ...RESULTS.unassigned,
        { dependencyId: DB, status: 'shared', reason: 'library_shared', findingIds: [SECOND] },
      ],
    });

    expect(focusedItem()).toBe(SECOND);
  });

  it('moves focus to its heading when that piece has gone', () => {
    const app = open();
    focus(item(SECOND));

    app.results(RESULTS);

    expect(document.activeElement).toBe(inspector().querySelector('h2'));
  });

  it('closes, and moves focus to the graph, when the dependency has gone', () => {
    const app = open();
    focus(item(SECOND));

    app.results({
      ...RESULTS,
      dependencies: RESULTS.dependencies.filter((d) => d.id !== DB),
      findings: RESULTS.findings.filter((f) => f.id !== DB),
      attributions: RESULTS.attributions.slice(0, 2),
    });
    app.status({ state: 'complete', summary });

    expect(noInspector()).toBe(true);
    expect(document.activeElement).toBe(screen.getByRole('group', { name: 'Dependency graph' }));
  });

  it('leaves focus alone when it was elsewhere', () => {
    const app = open();
    focus(button('Scan workspace'));

    app.results(RESULTS);

    expect(document.activeElement).toBe(button('Scan workspace'));
  });

  it.each([
    ['while a new scan runs', { state: 'running' as const }],
    ['after a scan fails', { state: 'failed' as const, showingEarlierResults: true as const }],
    [
      'after a scan is cancelled',
      { state: 'cancelled' as const, showingEarlierResults: true as const },
    ],
  ])('shows the earlier results %s', (_, status) => {
    const app = open();

    app.status(status);

    expect(evidenceItems()).toHaveLength(2);
  });
});
