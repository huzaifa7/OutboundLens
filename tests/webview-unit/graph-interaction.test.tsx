import { act, cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeAll, describe, expect, it } from 'vitest';
import { installFlowStubs } from './flow-stubs.ts';
import {
  API,
  button,
  DB,
  LOOSE,
  node,
  RESULTS,
  saves,
  showGraph,
  WEB,
  WORKER,
  wrapper,
} from './graph-fixture.ts';
import { setting } from './view-fixtures.ts';

const press = (key: string, modifiers: { shiftKey?: boolean; ctrlKey?: boolean } = {}): void => {
  const target = document.activeElement;
  if (!target) throw new Error('nothing has focus');
  act(() => {
    fireEvent.keyDown(target, { key, ...modifiers });
  });
};
const focus = (id: string): void => {
  act(() => {
    node(id).focus();
  });
};
const focused = (): string | null | undefined =>
  document.activeElement?.closest('.react-flow__node')?.getAttribute('data-id');

const selection = (): HTMLElement | null => screen.queryByRole('region', { name: 'Selection' });
const faded = (id: string): boolean => wrapper(id).classList.contains('graph-faded');
const line = (applicationId: string, dependencyId: string): Element => {
  const element = document.querySelector(
    `.react-flow__edge[data-id="${applicationId} ${dependencyId}"]`,
  );
  if (!element) throw new Error('no line');
  return element;
};
const position = (id: string): string => (wrapper(id) as HTMLElement).style.transform;

describe('moving around the graph', () => {
  beforeAll(installFlowStubs);
  afterEach(cleanup);

  it('highlights what a selected node is joined to and fades the rest', () => {
    showGraph();

    fireEvent.click(node(API.id));

    expect(wrapper(API.id).classList.contains('selected')).toBe(true);
    expect(node(API.id).getAttribute('aria-pressed')).toBe('true');
    expect([faded(API.id), faded(DB), faded(WEB)]).toEqual([false, false, false]);
    expect([faded(WORKER.id), faded(LOOSE)]).toEqual([true, true]);
    expect(line(API.id, DB).classList.contains('graph-line-selected')).toBe(true);
    expect(line(WORKER.id, WEB).classList.contains('graph-faded')).toBe(true);
  });

  it('shows every application that uses a selected dependency', () => {
    showGraph();

    fireEvent.click(node(WEB));

    expect([faded(API.id), faded(WORKER.id)]).toEqual([false, false]);
    expect([faded(DB), faded(LOOSE)]).toEqual([true, true]);
  });

  it('says what is selected, without showing the evidence', () => {
    showGraph();

    fireEvent.click(node(DB));

    const bar = selection()?.textContent ?? '';
    expect(bar).toContain('beta.invalid');
    expect(bar).toContain('Database · SQL Server');
    expect(bar).toContain('Confirmed');
    expect(bar).not.toContain('appsettings.json');
    expect(bar).not.toContain(setting().maskedValue);
  });

  it.each([
    [API.id, '2 dependencies'],
    [WORKER.id, '1 dependency'],
  ])('says how many dependencies a selected application has', (id, count) => {
    showGraph();

    fireEvent.click(node(id));

    expect(selection()?.textContent).toContain(count);
  });

  it('says when a selected application has none', () => {
    const app = showGraph();
    app.results({ ...RESULTS, attributions: [] });

    fireEvent.click(node(WORKER.id));

    expect(selection()?.textContent).toContain('No dependencies');
  });

  it('says why a dependency has no application', () => {
    showGraph();

    fireEvent.click(node(LOOSE));

    expect(selection()?.textContent).toContain('Unattributed');
    expect(selection()?.textContent).toContain('No project contains this file.');
  });

  it('clears the selection from the bar, the background or Escape', () => {
    showGraph();

    fireEvent.click(node(DB));
    fireEvent.click(button('Clear selection'));
    expect(selection()).toBeNull();
    expect(faded(LOOSE)).toBe(false);

    fireEvent.click(node(DB));
    fireEvent.click(document.querySelector('.react-flow__pane') ?? document.body);
    expect(selection()).toBeNull();

    focus(DB);
    press('Enter');
    expect(selection()).not.toBeNull();
    press('Escape');
    expect(selection()).toBeNull();
  });

  it.each([
    ['an application', API.id],
    ['a dependency', DB],
  ])('goes to the first entry for %s in the list', async (_, id) => {
    showGraph();
    fireEvent.click(node(id));

    fireEvent.click(button('Show in list'));

    expect(button('List').getAttribute('aria-pressed')).toBe('true');
    const entry = document.querySelector<HTMLElement>(`[data-node-id="${id}"]`);
    await waitFor(() => {
      expect(document.activeElement).toBe(entry);
    });
    for (let d = entry?.closest('details'); d; d = d.parentElement?.closest('details')) {
      expect(d.open).toBe(true);
    }
  });

  it('is one tab stop, starting at the first application', () => {
    showGraph();

    const stops = [...document.querySelectorAll('.graph-node[tabindex="0"]')];

    expect(stops).toEqual([node(API.id)]);
    expect(document.querySelectorAll('.react-flow__node[tabindex="0"]')).toHaveLength(0);
    expect(document.querySelectorAll('.react-flow__edge[tabindex="0"]')).toHaveLength(0);
  });

  it('moves the tab stop to the selected node', () => {
    showGraph();

    fireEvent.click(node(DB));

    expect([...document.querySelectorAll('.graph-node[tabindex="0"]')]).toEqual([node(DB)]);
  });

  it('moves between nodes with the arrow keys', () => {
    showGraph();
    focus(API.id);

    press('ArrowDown');
    expect(focused()).toBe(WORKER.id);
    press('ArrowUp');
    expect(focused()).toBe(API.id);
    press('ArrowRight');
    expect(focused()).toBe(WEB);
    press('ArrowDown');
    expect(focused()).toBe(DB);
    press('ArrowLeft');
    expect(focused()).toBe(WORKER.id);
  });

  it.each(['Enter', ' '])('selects with %j', (key) => {
    showGraph();
    focus(DB);

    press(key);

    expect(wrapper(DB).classList.contains('selected')).toBe(true);
  });

  it('moves the focused node with Shift and an arrow key', () => {
    const app = showGraph();
    focus(DB);
    const others = [position(API.id), position(WEB), position(LOOSE)];
    const before = position(DB);

    press('ArrowRight', { shiftKey: true });

    expect(position(DB)).not.toBe(before);
    expect([position(API.id), position(WEB), position(LOOSE)]).toEqual(others);
    expect(saves(app).at(-1)?.moved).toMatchObject([{ id: DB }]);
  });

  it('forgets moved positions on Re-arrange', () => {
    const app = showGraph();
    const before = position(DB);
    focus(DB);
    press('ArrowDown', { shiftKey: true });

    fireEvent.click(button('Re-arrange'));

    expect(position(DB)).toBe(before);
    expect(saves(app).at(-1)).toMatchObject({ moved: [] });
    expect(saves(app).at(-1)?.viewport).toBeUndefined();
  });

  it('keeps the selection and moved nodes on Fit to view', () => {
    const app = showGraph();
    focus(DB);
    press('ArrowDown', { shiftKey: true });
    fireEvent.click(node(DB));
    const moved = position(DB);

    fireEvent.click(button('Fit to view'));

    expect(selection()).not.toBeNull();
    expect(position(DB)).toBe(moved);
    expect(saves(app).at(-1)).toMatchObject({ selectedId: DB, moved: [{ id: DB }] });
    expect(saves(app).at(-1)?.viewport).toBeUndefined();
  });

  it('clears the selection on Reset view, but leaves moved nodes', () => {
    const app = showGraph();
    focus(DB);
    press('ArrowDown', { shiftKey: true });
    fireEvent.click(node(DB));

    fireEvent.click(button('Reset view'));

    expect(selection()).toBeNull();
    expect(saves(app).at(-1)?.selectedId).toBeUndefined();
    expect(saves(app).at(-1)?.moved).toHaveLength(1);
  });

  it.each([
    ['+', 'Zoom in'],
    ['-', 'Zoom out'],
  ])('zooms with %s and with the %s button', async (key, name) => {
    const app = showGraph();
    focus(DB);
    const zoom = (): number => saves(app).at(-1)?.viewport?.zoom ?? 1;

    press(key);
    await waitFor(() => {
      expect(zoom()).not.toBe(1);
    });
    const once = zoom();
    fireEvent.click(button(name));
    await waitFor(() => {
      expect(zoom()).not.toBe(once);
    });
    expect(once > 1).toBe(key === '+');
  });

  it('pans with Ctrl and an arrow key', async () => {
    const app = showGraph();
    focus(DB);
    const shownFrom = Number(
      /translate\(([-\d.]+)px/.exec(
        document.querySelector<HTMLElement>('.react-flow__viewport')?.style.transform ?? '',
      )?.[1],
    );

    press('ArrowRight', { ctrlKey: true });

    await waitFor(() => {
      expect(saves(app).at(-1)?.viewport?.x).toBe(shownFrom - 80);
    });
    expect(focused()).toBe(DB);
  });

  it('fits with 0', () => {
    const app = showGraph({ view: 'graph', moved: [], viewport: { x: 10, y: 10, zoom: 2 } });
    focus(DB);

    press('0');

    expect(saves(app).at(-1)?.viewport).toBeUndefined();
  });

  it.each(['Fit to view', 'Reset view', 'Re-arrange'])(
    '%s really moves the view, even after nodes have been redrawn',
    async (name) => {
      showGraph({ view: 'graph', moved: [], viewport: { x: 10, y: 10, zoom: 3 } });
      // Selecting replaces the node objects, which once stopped the fit from happening.
      fireEvent.click(node(DB));

      fireEvent.click(button(name));

      await waitFor(() => {
        expect(
          document.querySelector<HTMLElement>('.react-flow__viewport')?.style.transform,
        ).not.toContain('scale(3)');
      });
    },
  );

  it('keeps focus on the same node when the graph is replaced', () => {
    const app = showGraph();
    focus(DB);

    app.results({ ...RESULTS });

    expect(focused()).toBe(DB);
  });

  it('moves focus to the graph when the focused node goes', () => {
    const app = showGraph();
    focus(LOOSE);

    app.results({ ...RESULTS, dependencies: RESULTS.dependencies.slice(0, 2), unassigned: [] });

    expect(document.activeElement).toBe(document.querySelector('.graph-canvas'));
  });

  it('returns focus to the node after looking at the list', async () => {
    showGraph();
    focus(DB);

    fireEvent.click(button('List'));
    fireEvent.click(button('Graph'));

    await waitFor(() => {
      expect(focused()).toBe(DB);
    });
  });

  it('gives each node a spoken description', () => {
    showGraph();

    expect(node(API.id).getAttribute('aria-label')).toBe(
      'Shop.Api, application, uses alpha.invalid indirectly, beta.invalid',
    );
    expect(node(LOOSE).getAttribute('aria-label')).toBe(
      'gamma.invalid, dependency, Cache, unresolved, unattributed, no connections',
    );
    expect(node(API.id).getAttribute('role')).toBe('button');
  });
});
