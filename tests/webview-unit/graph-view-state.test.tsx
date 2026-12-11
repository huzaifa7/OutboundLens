import { act, cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeAll, describe, expect, it } from 'vitest';
import { validateWebviewMessage } from '@outboundlens/contracts';
import { installFlowStubs } from './flow-stubs.ts';
import { button, DB, LOOSE, node, RESULTS, saves, showGraph, wrapper } from './graph-fixture.ts';
import { summary } from './view-fixtures.ts';

const selection = (): HTMLElement | null => screen.queryByRole('region', { name: 'Selection' });
const viewport = (): string =>
  document.querySelector<HTMLElement>('.react-flow__viewport')?.style.transform ?? '';
const GONE = '9'.repeat(32);

describe('what the graph remembers', () => {
  beforeAll(installFlowStubs);
  afterEach(cleanup);

  it('saves nothing until something is changed', () => {
    const app = showGraph();

    expect(saves(app)).toEqual([]);
  });

  it('restores the view, selection, moved nodes and zoom', () => {
    const app = showGraph({
      view: 'graph',
      selectedId: DB,
      moved: [{ id: DB, x: 900, y: 300 }],
      viewport: { x: 10, y: 20, zoom: 0.8 },
    });

    expect(selection()?.textContent).toContain('beta.invalid');
    expect((wrapper(DB) as HTMLElement).style.transform).toContain('900px');
    expect(viewport()).toContain('translate(10px,20px) scale(0.8)');
    expect(saves(app)).toEqual([]);
  });

  it('restores the list view', () => {
    showGraph({ view: 'list', moved: [] });

    expect(button('List').getAttribute('aria-pressed')).toBe('true');
  });

  it('saves a selection and its clearing, as a message the host accepts', () => {
    const app = showGraph();

    fireEvent.click(node(DB));

    expect(saves(app)).toEqual([{ view: 'graph', selectedId: DB, moved: [] }]);
    expect(app.vscode.ofType('webview/saveGraphView').every((m) => validateWebviewMessage(m))).toBe(
      true,
    );

    fireEvent.click(button('Clear selection'));

    expect(saves(app).at(-1)).toEqual({ view: 'graph', moved: [] });
  });

  it('saves which view is showing', () => {
    const app = showGraph();

    fireEvent.click(button('List'));

    expect(saves(app).at(-1)).toEqual({ view: 'list', moved: [] });

    fireEvent.click(button('Graph'));

    expect(saves(app).at(-1)).toEqual({ view: 'graph', moved: [] });
  });

  it('saves the zoom once the wheel stops, not at every step', async () => {
    const app = showGraph();
    const pane = document.querySelector('.react-flow__pane') ?? document.body;

    for (let i = 0; i < 3; i++) fireEvent.wheel(pane, { deltaY: 100, clientX: 500, clientY: 400 });

    expect(saves(app)).toEqual([]);
    await waitFor(() => {
      expect(saves(app)).toHaveLength(1);
    });
    expect(saves(app)[0]?.viewport?.zoom).toBeLessThan(1);
  });

  it('drops what a finished scan no longer has, and keeps the rest', () => {
    const app = showGraph({
      view: 'graph',
      selectedId: LOOSE,
      moved: [
        { id: DB, x: 900, y: 300 },
        { id: GONE, x: 1, y: 1 },
        { id: LOOSE, x: 900, y: 500 },
      ],
      viewport: { x: 10, y: 20, zoom: 0.8 },
    });

    app.status({ state: 'running' });
    app.results({ ...RESULTS, dependencies: RESULTS.dependencies.slice(0, 2), unassigned: [] });
    app.status({ state: 'complete', summary });

    expect(saves(app).at(-1)).toEqual({
      view: 'graph',
      moved: [{ id: DB, x: 900, y: 300 }],
      viewport: { x: 10, y: 20, zoom: 0.8 },
    });
    expect(selection()).toBeNull();
    expect(viewport()).toContain('scale(0.8)');
  });

  it('drops nothing while a scan is still running or when it did not finish', () => {
    const saved = {
      view: 'graph' as const,
      selectedId: LOOSE,
      moved: [{ id: LOOSE, x: 900, y: 500 }],
    };
    const app = showGraph(saved);

    app.status({ state: 'running' });
    app.results({ ...RESULTS, dependencies: RESULTS.dependencies.slice(0, 2), unassigned: [] });
    app.status({ state: 'cancelled' });

    expect(saves(app)).toEqual([]);
  });

  it('keeps the state when the host sends it again', () => {
    const app = showGraph();
    fireEvent.click(node(DB));

    act(() => {
      app.vscode.deliver({
        protocolVersion: '1.5',
        type: 'host/graphView',
        payload: { view: 'graph', moved: [] },
      });
    });

    expect(selection()).toBeNull();
    expect(saves(app)).toHaveLength(1);
  });
});
