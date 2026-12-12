import { cleanup, fireEvent, waitFor } from '@testing-library/react';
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
const DB = 'd'.repeat(32);
const LOOSE = 'f'.repeat(32);

const found = {
  applications: [API],
  dependencies: [
    dependency(DB, { category: 'database', product: 'postgresql', status: 'inferred' }),
    dependency(LOOSE, { category: 'cache', status: 'unresolved' }),
  ],
  findings: [setting(), setting({ id: '2'.repeat(32), label: 'cache.invalid' })],
  attributions: [attribution(DB, [setting().id], { via: 'library', library: 'Shop.Data' })],
  unassigned: [
    {
      dependencyId: LOOSE,
      status: 'unattributed' as const,
      reason: 'no_owning_project' as const,
      findingIds: ['2'.repeat(32)] as [string],
    },
  ],
} satisfies Partial<ScanResultsPayload>;

function shown(results: Partial<ScanResultsPayload> = found): void {
  const app = renderApp('graph');
  app.status({ state: 'complete', summary });
  app.results(results);
}

const node = (id: string): HTMLElement => {
  const element = document.querySelector<HTMLElement>(
    `.react-flow__node[data-id="${id}"] .graph-node`,
  );
  if (!element) throw new Error(`no node ${id}`);
  return element;
};
const label = (): HTMLElement | null => document.querySelector<HTMLElement>('.graph-label');

/** Turns the mouse wheel over the background, far enough to make every node tiny. */
const zoomOut = (): void => {
  const pane = document.querySelector('.react-flow__pane');
  if (!pane) throw new Error('no graph');
  fireEvent.wheel(pane, { deltaY: 1500, clientX: 500, clientY: 400 });
};

/** Enough dependencies that fitting them all on screen means drawing them very small. */
function many(): Partial<ScanResultsPayload> {
  const ids = Array.from({ length: 400 }, (_, i) => String(i).padStart(32, '0'));
  return {
    applications: [API],
    dependencies: ids.map((id) => dependency(id)),
    findings: ids.map((id, i) => setting({ id, label: `host-${String(i)}.invalid` })),
    attributions: ids.map((id) => attribution(id, [id])),
  };
}

describe('graph nodes', () => {
  beforeAll(installFlowStubs);
  afterEach(cleanup);

  it('says the category, product and status of a dependency', () => {
    shown();

    expect(node(DB).textContent).toContain('Database · PostgreSQL');
    expect(node(DB).textContent).toContain('Inferred');
    expect(node(DB).classList.contains('category-database')).toBe(true);
    expect(node(LOOSE).textContent).toContain('Cache');
    expect(node(LOOSE).textContent).toContain('Unresolved');
    expect(node(LOOSE).textContent).toContain('Unattributed');
  });

  it('says the kind of an application, and its project when the name is not unique', () => {
    const twin = application({ id: 'c'.repeat(32), projectPath: 'old/Shop.Api/Shop.Api.csproj' });

    shown({ ...found, applications: [API, twin] });

    expect(node(API.id).textContent).toContain('Web application or API');
    expect(node(API.id).textContent).toContain(API.projectPath);
    expect(node(twin.id).textContent).toContain(twin.projectPath);
  });

  it('shows status with words, never with a dashed border', () => {
    shown();

    for (const id of [DB, LOOSE]) {
      expect(node(id).getAttribute('style') ?? '').not.toContain('dashed');
      expect(node(id).className).not.toContain('dashed');
    }
  });

  it('draws no text when zoomed far out', async () => {
    shown(many());

    zoomOut();

    await waitFor(() => {
      expect(document.querySelector('.graph-node-far')).not.toBeNull();
    });
    const far = [...document.querySelectorAll('.graph-node')];
    expect(far).toHaveLength(401);
    expect(far.every((n) => n.classList.contains('graph-node-far'))).toBe(true);
    expect(far.every((n) => n.textContent === '')).toBe(true);
    // Draws 400 nodes in a simulated browser: about 2 s alone, over 5 s when the whole suite shares the machine.
  }, 20_000);

  it('opens a large graph with its names showing, not shrunk to fit', async () => {
    shown(many());

    await waitFor(() => {
      expect(
        document.querySelector<HTMLElement>('.react-flow__viewport')?.style.transform,
      ).toContain('scale(0.5)');
    });
    expect(document.querySelector('.graph-node-far')).toBeNull();
  });

  it('draws text at a readable zoom', () => {
    shown();

    expect(document.querySelector('.graph-node-far')).toBeNull();
  });

  it('labels a node that the pointer is over, and takes the label away after', () => {
    shown();
    expect(label()).toBeNull();

    fireEvent.mouseEnter(node(DB));

    expect(label()?.textContent).toContain(setting().label);
    expect(label()?.textContent).toContain('Database · PostgreSQL');
    expect(label()?.textContent).toContain('Inferred');

    fireEvent.mouseLeave(node(DB));

    expect(label()).toBeNull();
  });

  it('labels a node that has focus', () => {
    shown();

    fireEvent.focus(node(LOOSE));

    expect(label()?.textContent).toContain('cache.invalid');
    expect(label()?.textContent).toContain('Unresolved');
    expect(label()?.textContent).toContain('Unattributed');

    fireEvent.blur(node(LOOSE));

    expect(label()).toBeNull();
  });

  it('labels a selected node, even when zoomed far out', async () => {
    shown(many());
    const first = '0'.repeat(32);
    zoomOut();
    await waitFor(() => {
      expect(node(first).classList.contains('graph-node-far')).toBe(true);
    });

    fireEvent.click(node(first));

    expect(label()?.textContent).toContain('host-0.invalid');
    expect(label()?.textContent).toContain('HTTP/API');
  });

  it('labels an application with its kind', () => {
    shown();

    fireEvent.click(node(API.id));

    expect(label()?.textContent).toContain('Shop.Api');
    expect(label()?.textContent).toContain('Web application or API');
  });
});
