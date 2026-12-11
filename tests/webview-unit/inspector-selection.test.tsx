import { act, cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeAll, describe, expect, it } from 'vitest';
import { NODE_WIDTH } from '../../src/webview/src/graph/arrange.ts';
import { installFlowStubs } from './flow-stubs.ts';
import { API, button, DB, node, saves, showGraph, WEB } from './graph-fixture.ts';
import { inspector, noInspector, text } from './inspector-fixture.ts';

const selection = (): HTMLElement | null => screen.queryByRole('region', { name: 'Selection' });
const said = (): string => screen.getByTestId('inspector-announcement').textContent;
const focus = (element: HTMLElement): void => {
  act(() => {
    element.focus();
  });
};

describe('selecting, and the inspector', () => {
  beforeAll(installFlowStubs);
  afterEach(cleanup);

  it('is not there until a dependency is selected', () => {
    showGraph();

    expect(noInspector()).toBe(true);
    expect(said()).toBe('');
  });

  it('takes the place of the selection bar for a dependency', () => {
    showGraph();

    fireEvent.click(node(DB));

    expect(text(inspector())).toContain('beta.invalid');
    expect(selection()).toBeNull();
  });

  it('shows only the newly selected dependency', () => {
    showGraph();
    fireEvent.click(node(DB));

    fireEvent.click(node(WEB));

    expect(text(inspector())).toContain('alpha.invalid');
    expect(text(inspector())).not.toContain('beta.invalid');
  });

  it('closes for an application, which keeps its bar', () => {
    showGraph();
    fireEvent.click(node(DB));

    fireEvent.click(node(API.id));

    expect(noInspector()).toBe(true);
    expect(selection()?.textContent).toContain('2 dependencies');
  });

  it.each([
    ['Close', () => fireEvent.click(within(inspector()).getByRole('button', { name: 'Close' }))],
    ['Escape', () => fireEvent.keyDown(button('Show in list'), { key: 'Escape' })],
  ])('is closed by %s, which clears the selection and goes back to the node', (_, close) => {
    const app = showGraph();
    fireEvent.click(node(DB));

    act(() => {
      close();
    });

    expect(noInspector()).toBe(true);
    expect(saves(app).at(-1)).toEqual({ view: 'graph', moved: [] });
    expect(document.activeElement).toBe(node(DB));
  });

  it('does not take focus when a node is selected', () => {
    showGraph();
    focus(node(DB));

    fireEvent.keyDown(node(DB), { key: 'Enter' });

    expect(noInspector()).toBe(false);
    expect(document.activeElement).toBe(node(DB));
  });

  it('is reached with Tab from the graph and left with Shift+Tab, staying open', async () => {
    const user = userEvent.setup();
    showGraph();
    fireEvent.click(node(DB));
    focus(node(DB));

    // The drawing library puts a link of its own at the corner of the graph.
    for (let step = 0; step < 3 && !inspector().contains(document.activeElement); step++) {
      await user.tab();
    }
    expect(document.activeElement).toBe(button('Show in list'));

    await user.tab({ shift: true });

    expect(document.activeElement).toBe(node(DB));
    expect(noInspector()).toBe(false);
  });

  it('announces the dependency and how much evidence there is, on opening and on change', () => {
    showGraph();

    fireEvent.click(node(DB));
    expect(said()).toBe('beta.invalid, 1 piece of evidence');

    fireEvent.click(node(WEB));
    expect(said()).toBe('alpha.invalid, 1 piece of evidence');
    expect(screen.getByTestId('inspector-announcement').getAttribute('aria-live')).toBe('polite');
  });
});

describe('the graph making room for the inspector', () => {
  /** What is watching which element for a change of size. */
  const watching: { target: Element; changed: () => void }[] = [];

  class Watched {
    private readonly callback: ResizeObserverCallback;

    constructor(callback: ResizeObserverCallback) {
      this.callback = callback;
    }

    observe(target: Element): void {
      const changed = (): void => {
        const entry = { target, contentRect: { width: 1000, height: 800 } };
        this.callback([entry as unknown as ResizeObserverEntry], this);
      };
      watching.push({ target, changed });
      changed();
    }

    unobserve(): void {
      // Nothing to do.
    }

    disconnect(): void {
      // Nothing to do.
    }
  }

  beforeAll(() => {
    installFlowStubs();
    Object.assign(globalThis, { ResizeObserver: Watched });
  });
  afterEach(() => {
    cleanup();
    watching.length = 0;
  });

  const canvas = (): HTMLElement => screen.getByRole('group', { name: 'Dependency graph' });
  const looking = (): number => {
    const transform =
      document.querySelector<HTMLElement>('.react-flow__viewport')?.style.transform ?? '';
    return Number(/translate\((-?[\d.]+)px/.exec(transform)?.[1]);
  };
  const narrowTo = (width: number): void => {
    Object.defineProperty(canvas(), 'offsetWidth', { configurable: true, get: () => width });
    act(() => {
      for (const { target, changed } of [...watching]) if (target === canvas()) changed();
    });
  };
  const at = (x: number) =>
    showGraph({
      view: 'graph',
      selectedId: DB,
      moved: [{ id: DB, x, y: 100 }],
      viewport: { x: 0, y: 0, zoom: 1 },
    });

  it('moves just enough to keep the selected node in view, without remembering it', async () => {
    const app = at(700);

    narrowTo(600);

    await waitFor(() => {
      expect(looking()).toBeLessThan(0);
    });
    // The node's right edge ends up just inside the narrower graph.
    expect(700 + NODE_WIDTH + looking()).toBeLessThanOrEqual(600);
    expect(700 + NODE_WIDTH + looking()).toBeGreaterThan(550);
    expect(saves(app)).toEqual([]);
  });

  it.each([
    ['it is still in view', 100],
    ['it was already out of view', 3000],
  ])('stays where it is when %s', async (_, x) => {
    at(x);

    narrowTo(600);
    await new Promise((done) => setTimeout(done, 20));

    expect(looking()).toBe(0);
  });
});
