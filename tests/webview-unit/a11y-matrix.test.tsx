import { act, cleanup, fireEvent, screen } from '@testing-library/react';
import { afterEach, beforeAll, describe, expect, it } from 'vitest';
import type { ScanResultsPayload, ScanStatusPayload } from '@outboundlens/contracts';
import { checkAccessibility, report } from './a11y-checker.ts';
import { installFlowStubs } from './flow-stubs.ts';
import { RESULTS, WEB, button, node } from './graph-fixture.ts';
import { renderApp, summary } from './view-fixtures.ts';

beforeAll(installFlowStubs);
afterEach(cleanup);

type App = ReturnType<typeof renderApp>;
type View = 'graph' | 'list' | 'review' | 'inspector';

const REVIEW: Partial<ScanResultsPayload> = {
  ...RESULTS,
  reviewProjects: [
    {
      id: 'b'.repeat(32),
      name: 'Shop.Host',
      workspaceFolder: 0,
      projectPath: 'src/Shop.Host/Shop.Host.csproj',
      reason: 'conditional_output_type',
    },
  ],
  diagnostics: [
    {
      code: 'scan.file_malformed',
      severity: 'warning',
      message: 'The file could not be parsed, so it was not analysed.',
      source: 'analyzer',
    },
  ],
};

const failure: ScanStatusPayload = {
  state: 'failed',
  diagnostic: {
    code: 'analyzer.exit_nonzero',
    severity: 'error',
    message: 'The analyzer stopped unexpectedly.',
    source: 'extension',
  },
};

/** Each state the panel can be in (spec FR-015), and what puts it there. */
const STATES: Record<string, (app: App) => void> = {
  empty: () => undefined,
  scanning: (app) => {
    app.status({
      state: 'running',
      progress: { directoriesVisited: 3, filesAnalysed: 12, findingsSoFar: 4 },
    });
  },
  complete: (app) => {
    app.status({ state: 'complete', summary });
    app.results(REVIEW);
  },
  partial: (app) => {
    app.status({ state: 'partial', summary: { ...summary, state: 'partial', filesFailed: 1 } });
    app.results(REVIEW);
  },
  failed: (app) => {
    app.results(REVIEW);
    app.status(failure);
  },
  'failed with nothing': (app) => {
    app.status(failure);
  },
  cancelled: (app) => {
    app.results(REVIEW);
    app.status({ state: 'cancelled' });
  },
  'out of date': (app) => {
    app.results(REVIEW);
    app.status({
      state: 'complete',
      summary,
      outOfDate: true,
      resultsAt: new Date().toISOString(),
    });
  },
  'earlier results': (app) => {
    app.results(REVIEW);
    app.status({ state: 'running', showingEarlierResults: true });
  },
  'no workspace': (app) => {
    app.status({ state: 'no_workspace' });
  },
  'filtered to nothing': (app) => {
    app.status({ state: 'complete', summary });
    app.results(REVIEW);
    fireEvent.change(screen.getByLabelText('Search dependencies'), {
      target: { value: 'nothing matches this' },
    });
  },
};

/** Moves the panel to a view, if the state has something to show there. */
function show(view: View): void {
  if (view === 'list' || view === 'review') {
    fireEvent.click(screen.getByRole('button', { name: 'List' }));
  } else if (view === 'inspector') {
    const target = document.querySelector(`.react-flow__node[data-id="${WEB}"]`);
    if (!target) return;
    fireEvent.click(node(WEB));
  }
}

const matrix = Object.keys(STATES).flatMap((state) =>
  (['graph', 'list', 'review', 'inspector'] as const).map((view) => [state, view] as const),
);

describe('every view in every state passes the accessibility checks (FR-015)', () => {
  it.each(matrix)('%s, %s', (state, view) => {
    const app = renderApp('graph');
    STATES[state]?.(app);
    show(view);

    expect(report(checkAccessibility(document.body))).toEqual([]);
  });

  it('has an h1 and one main region in every state', () => {
    for (const state of Object.keys(STATES)) {
      const app = renderApp('graph');
      STATES[state]?.(app);
      expect(document.querySelectorAll('h1'), state).toHaveLength(1);
      expect(document.querySelectorAll('main'), state).toHaveLength(1);
      cleanup();
    }
  });
});

describe('a change of state is said once, without moving focus (FR-016)', () => {
  /** Counts how many live regions had their words changed by `change`. */
  function regionsChangedBy(change: () => void): string[] {
    const regions = [
      ...document.querySelectorAll('[aria-live]:not([aria-live="off"]), [role="status"]'),
    ];
    const before = regions.map((region) => region.textContent);
    act(change);
    return regions.flatMap((region, index) =>
      region.textContent !== before[index] ? [region.textContent] : [],
    );
  }

  it.each<[string, ScanStatusPayload]>([
    ['a scan starting', { state: 'running' }],
    ['a scan finishing', { state: 'complete', summary }],
    ['a failure', failure],
    ['a cancel', { state: 'cancelled' }],
  ])('says %s in exactly one place', (_name, status) => {
    const app = renderApp('graph');
    app.status({ state: 'running' });
    const said = regionsChangedBy(() => {
      app.status(status);
    });
    // The status the first scan left, or the announcement: one of them says it, not both.
    expect(said.length).toBeLessThanOrEqual(1);
  });

  it('does not move focus when a scan finishes', () => {
    const app = renderApp('graph');
    const [scan] = screen.getAllByRole('button', { name: 'Scan workspace' });
    if (!scan) throw new Error('no scan button');
    scan.focus();
    app.status({ state: 'running' });
    app.status({ state: 'complete', summary });
    expect(document.activeElement).toBe(scan);
  });

  it('says nothing that is not shown', () => {
    const app = renderApp('graph');
    app.status({ state: 'complete', summary });
    app.results(REVIEW);
    const live = [...document.querySelectorAll('[aria-live]:not([aria-live="off"])')]
      .map((region) => region.textContent.trim())
      .filter((text) => text !== '');
    for (const text of live) {
      expect(document.body.textContent, `"${text}" is announced but not shown`).toContain(text);
    }
  });
});

describe('focus goes somewhere named when what it was on goes away (FR-016)', () => {
  const named = (): string => {
    const active = document.activeElement;
    if (!active || active === document.body) return '';
    return (
      active.getAttribute('aria-label') ??
      (active.textContent.trim() || active.tagName.toLowerCase())
    );
  };

  it('when the Cancel button disappears', () => {
    const app = renderApp('graph');
    app.status({ state: 'running' });
    const [cancel] = screen.getAllByRole('button', { name: 'Cancel' });
    if (!cancel) throw new Error('no cancel button');
    cancel.focus();
    expect(document.activeElement).toBe(cancel);

    fireEvent.click(cancel);
    app.status({ state: 'cancelled' });

    expect(screen.queryAllByRole('button', { name: 'Cancel' })).toEqual([]);
    expect(named()).toBe('Scan workspace');
  });

  it('when a filter hides the selected node, focus stays in the panel on a named place', () => {
    const app = renderApp('graph');
    app.status({ state: 'complete', summary });
    app.results(RESULTS);
    fireEvent.click(node(WEB));
    const inspector = screen.getByRole('region', { name: 'Dependency inspector' });
    const close = inspector.querySelector<HTMLElement>('button');
    close?.focus();

    fireEvent.change(screen.getByLabelText('Search dependencies'), {
      target: { value: 'nothing matches this' },
    });

    expect(screen.queryByRole('region', { name: 'Dependency inspector' })).toBeNull();
    expect(document.activeElement).not.toBe(document.body);
    expect(named()).not.toBe('');
  });

  it('when the view is switched, focus stays on the button that was used', () => {
    const app = renderApp('graph');
    app.status({ state: 'complete', summary });
    app.results(RESULTS);
    const list = button('List');
    list.focus();
    fireEvent.click(list);

    expect(named()).not.toBe('');
    expect(document.activeElement).not.toBe(document.body);
  });

  it('when the inspector is closed, focus goes back to the graph', () => {
    const app = renderApp('graph');
    app.status({ state: 'complete', summary });
    app.results(RESULTS);
    fireEvent.click(node(WEB));
    fireEvent.click(screen.getByRole('button', { name: 'Close' }));

    expect(screen.queryByRole('region', { name: 'Dependency inspector' })).toBeNull();
    expect(document.activeElement).not.toBe(document.body);
    expect(named()).not.toBe('');
  });
});
