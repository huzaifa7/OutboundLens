import { cleanup, screen } from '@testing-library/react';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { installFlowStubs } from './flow-stubs.ts';
import { announced, renderApp, summary } from './view-fixtures.ts';

const NOTICE =
  'The workspace has changed since this scan, so these results may be out of date. Scan the workspace to refresh.';
const EARLIER = 'Showing the results of an earlier scan.';
const failure = {
  code: 'analyzer.exit_nonzero',
  severity: 'error' as const,
  message: 'The analyzer stopped unexpectedly.',
  source: 'extension' as const,
};

/** 14:32 on the day the tests pretend it is, in the machine's own time zone. */
const AT = new Date(2026, 11, 12, 14, 32, 5);
const OTHER_DAY = new Date(2026, 11, 10, 9, 5, 0);
const time = (date: Date): string =>
  date.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
const dateAndTime = (date: Date): string =>
  date.toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' });

beforeAll(installFlowStubs);
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date(2026, 11, 12, 16, 0, 0));
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe('saying when the results are from (FR-006)', () => {
  it('gives the time of a scan that finished today', () => {
    const app = renderApp();

    app.status({ state: 'complete', summary, resultsAt: AT.toISOString() });

    expect(screen.getByText(`Results from a scan at ${time(AT)}.`)).toBeTruthy();
  });

  it('gives the date as well when the scan was on another day', () => {
    const app = renderApp();

    app.status({ state: 'complete', summary, resultsAt: OTHER_DAY.toISOString() });

    expect(screen.getByText(`Results from a scan at ${dateAndTime(OTHER_DAY)}.`)).toBeTruthy();
  });

  it('says nothing about time before there are results', () => {
    const app = renderApp();

    app.status({ state: 'running' });

    expect(screen.queryByText(/Results from a scan/)).toBeNull();
  });
});

describe('labelling earlier results (FR-007)', () => {
  it.each([
    ['failed', { state: 'failed' as const, diagnostic: failure }],
    ['cancelled', { state: 'cancelled' as const }],
    ['running', { state: 'running' as const }],
  ])('says when the earlier results are from when a refresh is %s', (_, status) => {
    const app = renderApp();

    app.status({
      ...status,
      resultsAt: AT.toISOString(),
      showingEarlierResults: true,
    });

    expect(
      screen.getByText(`Showing the results of an earlier scan, from ${time(AT)}.`),
    ).toBeTruthy();
    expect(screen.queryByText(EARLIER)).toBeNull();
    // They are not given out as current.
    expect(screen.queryByText(/Results from a scan at/)).toBeNull();
  });

  it('still labels them when no time is known', () => {
    const app = renderApp();

    app.status({ state: 'failed', diagnostic: failure, showingEarlierResults: true });

    expect(screen.getByText(EARLIER)).toBeTruthy();
  });

  it('does not announce earlier results as what a failed scan found', () => {
    const app = renderApp();

    app.status({
      state: 'failed',
      diagnostic: failure,
      resultsAt: AT.toISOString(),
      showingEarlierResults: true,
    });

    expect(announced()).toBe(
      `Scan failed. ${failure.message} Showing the results of an earlier scan, from ${time(AT)}.`,
    );
  });
});

describe('the out-of-date notice (FR-002, FR-021)', () => {
  it('shows the notice while the results may be out of date, and leaves the results alone', () => {
    const app = renderApp();

    app.status({ state: 'complete', summary, resultsAt: AT.toISOString(), outOfDate: true });

    expect(screen.getAllByText(NOTICE).length).toBeGreaterThan(0);
    expect(screen.getByText(`Results from a scan at ${time(AT)}.`)).toBeTruthy();
  });

  it('shows no notice when the results are not known to be out of date', () => {
    const app = renderApp();

    app.status({ state: 'complete', summary, resultsAt: AT.toISOString() });

    expect(screen.queryByText(NOTICE)).toBeNull();
    expect(announced()).not.toContain('out of date');
  });

  it('removes the notice when a scan replaces the results', () => {
    const app = renderApp();
    app.status({ state: 'complete', summary, resultsAt: AT.toISOString(), outOfDate: true });

    app.status({ state: 'complete', summary, resultsAt: new Date().toISOString() });

    expect(screen.queryByText(NOTICE)).toBeNull();
  });

  it('keeps the notice with earlier results after a failed refresh', () => {
    const app = renderApp();

    app.status({
      state: 'failed',
      diagnostic: failure,
      resultsAt: AT.toISOString(),
      outOfDate: true,
      showingEarlierResults: true,
    });

    expect(screen.getAllByText(NOTICE).length).toBeGreaterThan(0);
    expect(
      screen.getByText(`Showing the results of an earlier scan, from ${time(AT)}.`),
    ).toBeTruthy();
  });

  it('announces the notice with the state, once, in the polite region', () => {
    const app = renderApp();

    app.status({ state: 'complete', summary, resultsAt: AT.toISOString(), outOfDate: true });

    const region = screen.getByTestId('scan-announcement');
    expect(region.getAttribute('aria-live')).toBe('polite');
    expect(region.textContent.match(/may be out of date/g)).toHaveLength(1);
    expect(region.textContent).toContain('Scan complete');
    expect(region.textContent).toContain(NOTICE);
  });

  it('does not move focus when the notice appears', () => {
    const app = renderApp();
    app.status({ state: 'complete', summary, resultsAt: AT.toISOString() });
    const scan = screen.getByRole('button', { name: 'Scan workspace' });
    scan.focus();

    app.status({ state: 'complete', summary, resultsAt: AT.toISOString(), outOfDate: true });

    expect(document.activeElement).toBe(scan);
  });

  it('shows the words as plain text, not as markup', () => {
    const app = renderApp();

    app.status({ state: 'complete', summary, resultsAt: AT.toISOString(), outOfDate: true });

    expect(document.querySelector('.scan-age')?.innerHTML).not.toMatch(/<(?!\/?p\b)[a-z]/);
  });
});

describe('saying how a scan ended, in words (FR-001, FR-005)', () => {
  it.each([
    ['complete', { state: 'complete' as const, summary }, 'Scan complete'],
    [
      'partial',
      { state: 'partial' as const, summary: { ...summary, state: 'partial' as const } },
      'Scan finished with problems',
    ],
    ['cancelled', { state: 'cancelled' as const }, 'Scan cancelled'],
    ['failed', { state: 'failed' as const, diagnostic: failure }, 'Scan failed'],
  ])('says in words that a scan %s', (_, status, words) => {
    const app = renderApp();

    app.status(status);

    expect(announced()).toContain(words);
    expect(screen.getByTestId('scan-announcement').getAttribute('aria-live')).toBe('polite');
  });

  it('shows what the scan is doing while it runs', () => {
    const app = renderApp();

    app.status({
      state: 'running',
      progress: { directoriesVisited: 4, filesAnalysed: 12, findingsSoFar: 3 },
    });

    expect(announced()).toBe('Scanning…');
    expect(screen.getByText('12 files analysed, 3 results so far')).toBeTruthy();
  });

  it.each([
    ['failed', { state: 'failed' as const, diagnostic: failure }],
    ['cancelled', { state: 'cancelled' as const }],
  ])('leaves the scan control usable after a scan %s', (_, status) => {
    const app = renderApp();

    app.status(status);

    const scan = screen.getByRole('button', { name: 'Scan workspace' });
    expect(scan.getAttribute('aria-disabled')).not.toBe('true');
  });
});
