import { cleanup, waitFor } from '@testing-library/react';
import { afterEach, beforeAll, describe, expect, it } from 'vitest';
import type { ScanResultsPayload } from '@outboundlens/contracts';
import { installFlowStubs } from './flow-stubs.ts';
import {
  application,
  attribution,
  dependency,
  renderApp,
  setting,
  summary,
} from './view-fixtures.ts';

const API = application();

/** `count` dependencies, each owned by the one application. */
function results(count: number): Partial<ScanResultsPayload> {
  const ids = Array.from({ length: count }, (_, i) => String(i).padStart(32, '0'));
  return {
    applications: [API],
    dependencies: ids.map((id) => dependency(id)),
    findings: ids.map((id, i) => setting({ id, label: `host-${String(i)}.invalid` })),
    attributions: ids.map((id) => attribution(id, [id])),
  };
}

const announcement = (): HTMLElement | null =>
  document.querySelector<HTMLElement>('[data-testid="drawing-announcement"]');
const line = (): HTMLElement | null => document.querySelector<HTMLElement>('.graph-busy');

/** Every text the announcement region holds from now on, in order. */
function recordAnnouncements(): string[] {
  const region = announcement();
  if (!region) throw new Error('The announcement region is not on the page');
  const texts: string[] = [];
  new MutationObserver(() => {
    const text = region.textContent;
    if (text !== '' && texts.at(-1) !== text) texts.push(text);
  }).observe(region, { subtree: true, childList: true, characterData: true });
  return texts;
}

// Finding H-010 (and H-008): a large graph takes seconds to draw. The panel says so in a region that
// is on the page before the drawing starts, so that a screen reader announces the change, and it
// ends on "Graph drawn." instead of emptying the region. How soon the visible line appears, and how
// long the page then stays able to answer, are measured in a real browser by `measure-graph.ts --busy`.
describe('saying that a large graph is being drawn', () => {
  beforeAll(installFlowStubs);
  afterEach(cleanup);

  it('is silent for a graph that is drawn at once', async () => {
    const app = renderApp('graph');
    const texts = recordAnnouncements();
    app.status({ state: 'complete', summary });
    app.results(results(20));

    await waitFor(() => {
      expect(document.querySelectorAll('.react-flow__node')).toHaveLength(21);
    });
    expect(line()).toBeNull();
    expect(texts).toEqual([]);
    expect(announcement()?.textContent).toBe('');
  });

  it('announces the drawing and the end of it in a region that was already there', async () => {
    const app = renderApp('graph');
    const region = announcement();
    expect(region).not.toBeNull();
    expect(region?.getAttribute('aria-live')).toBe('polite');
    const texts = recordAnnouncements();
    app.status({ state: 'complete', summary });
    app.results(results(600));

    await waitFor(
      () => {
        expect(document.querySelectorAll('.react-flow__node')).toHaveLength(601);
        expect(announcement()?.textContent).toBe('Graph drawn.');
      },
      { timeout: 20_000 },
    );
    expect(announcement()).toBe(region);
    // jsdom commits the start and the end of the drawing together, so only the end is seen here; the
    // order, "Drawing the graph…" then "Graph drawn.", is checked in a real editor by `a11y-pass.ts`.
    expect(texts.at(-1)).toBe('Graph drawn.');
    // The visible line is plain text, not a second live region, and is empty once drawn.
    expect(line()?.getAttribute('role')).toBeNull();
    expect(line()?.textContent).toBe('');
  }, 40_000);
});
