import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeAll, describe, expect, it } from 'vitest';
import { installFlowStubs } from './flow-stubs.ts';
import { button, DB, node, RESULTS } from './graph-fixture.ts';
import { announced, renderApp, setting, summary } from './view-fixtures.ts';

const EARLIER = 'Showing the results of an earlier scan.';
const nothing = {
  ...summary,
  applicationCount: 0,
  configFilesFound: 0,
  sourceFilesFound: 0,
  projectFilesFound: 0,
  findingCount: 0,
};
const problem = {
  code: 'scan.file_malformed',
  severity: 'warning' as const,
  message: 'The file could not be parsed.',
  source: 'analyzer' as const,
};
const failure = {
  code: 'analyzer.exit_nonzero',
  severity: 'error' as const,
  message: 'The analyzer stopped unexpectedly.',
  source: 'extension' as const,
};

const state = (): HTMLElement => screen.getByTestId('graph-state');
const said = (): string => state().textContent;
const nodes = (): number => document.querySelectorAll('.react-flow__node').length;

/** Presses a button in the message with the keyboard. */
async function press(name: string): Promise<void> {
  within(state()).getByRole('button', { name }).focus();
  await userEvent.keyboard('{Enter}');
}

/** A finished scan with a graph, then a second one that has just started. */
function scanningAgain() {
  const app = renderApp('graph');
  app.status({ state: 'complete', summary });
  app.results(RESULTS);
  app.status({ state: 'running', showingEarlierResults: true });
  return app;
}

describe('why there is no graph, or why it may be wrong', () => {
  beforeAll(installFlowStubs);
  afterEach(cleanup);

  it('offers to scan when nothing has been scanned', async () => {
    const app = renderApp('graph');

    expect(said()).toContain('This workspace has not been scanned yet.');
    await press('Scan workspace');

    expect(app.vscode.ofType('webview/requestScan')).toHaveLength(1);
  });

  it('asks for a folder when none is open', () => {
    const app = renderApp('graph');

    app.status({ state: 'no_workspace' });

    expect(said()).toContain('Open a folder to scan it.');
  });

  it('shows a first scan under way, and offers to cancel it', async () => {
    const app = renderApp('graph');
    app.status({ state: 'running' });

    expect(said()).toContain('Scanning the workspace');
    await press('Cancel');

    expect(app.vscode.ofType('webview/cancelScan')).toHaveLength(1);
  });

  it('says a repository is not supported, and what is', () => {
    const app = renderApp('graph');

    app.status({ state: 'complete', summary: nothing });

    expect(said()).toContain('does not look like a supported repository');
    expect(said()).toContain('C#');
  });

  it('says nothing was found, and what was looked for', () => {
    const app = renderApp('graph');

    app.status({ state: 'complete', summary: { ...nothing, sourceFilesFound: 3 } });

    expect(said()).toContain('No applications or external dependencies were found');
    expect(said()).toContain('configuration');
  });

  it('sends results it cannot draw to the list', async () => {
    const app = renderApp('graph');
    app.status({ state: 'complete', summary });
    app.results({ findings: [setting()] });

    expect(said()).toContain('A graph cannot be drawn from these results yet.');
    await press('See the list');

    expect(button('List').getAttribute('aria-pressed')).toBe('true');
  });

  it('warns that a partial scan may be incomplete, and goes to the problems', async () => {
    const app = renderApp('graph');
    app.status({ state: 'partial', summary: { ...summary, state: 'partial' } });
    app.results({ ...RESULTS, diagnostics: [problem] });

    expect(said()).toContain('may be incomplete');
    expect(nodes()).toBe(5);
    await press('See problems');

    expect(button('List').getAttribute('aria-pressed')).toBe('true');
    await waitFor(() => {
      expect(document.activeElement?.textContent).toContain('Problems (1)');
    });
  });

  it('says why a scan failed and offers to try again', async () => {
    const app = renderApp('graph');

    app.status({ state: 'failed', diagnostic: failure });

    expect(said()).toContain(failure.message);
    await press('Try again');
    expect(app.vscode.ofType('webview/requestScan')).toHaveLength(1);
  });

  it('says a scan was cancelled and offers to scan again', async () => {
    const app = renderApp('graph');

    app.status({ state: 'cancelled' });

    expect(said()).toContain('The scan was cancelled.');
    await press('Scan again');
    expect(app.vscode.ofType('webview/requestScan')).toHaveLength(1);
  });

  it('keeps the earlier graph usable while scanning again', () => {
    scanningAgain();

    expect(nodes()).toBe(5);
    expect(screen.getByText(EARLIER)).toBeTruthy();
    expect(button('Cancel')).toBeTruthy();
    fireEvent.click(node(DB));
    expect(screen.getByRole('region', { name: 'Dependency inspector' })).toBeTruthy();
  });

  it.each([
    ['failed', { state: 'failed' as const, diagnostic: failure }],
    ['cancelled', { state: 'cancelled' as const }],
  ])('keeps the earlier graph, labelled, when the new scan is %s', (_, status) => {
    const app = scanningAgain();

    app.status({ ...status, showingEarlierResults: true });

    expect(nodes()).toBe(5);
    expect(screen.getByText(EARLIER)).toBeTruthy();

    fireEvent.click(button('List'));

    expect(screen.getByText(EARLIER)).toBeTruthy();
  });

  it('drops the label once a scan finishes', () => {
    const app = scanningAgain();

    app.results(RESULTS);
    app.status({ state: 'complete', summary });

    expect(screen.queryByText(EARLIER)).toBeNull();
  });

  it.each([
    ['cancelled', { state: 'cancelled' as const }, `Scan cancelled. ${EARLIER}`],
    [
      'failed',
      { state: 'failed' as const, diagnostic: failure },
      `Scan failed. ${failure.message} ${EARLIER}`,
    ],
  ])('does not announce earlier results as what a %s scan found', (_, status, announcement) => {
    const app = scanningAgain();

    app.status({ ...status, showingEarlierResults: true });

    expect(announced()).toBe(announcement);
  });
});
