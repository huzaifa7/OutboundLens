import { cleanup, fireEvent, screen } from '@testing-library/react';
import { afterEach, beforeAll, describe, expect, it } from 'vitest';
import type { ScanResultsPayload } from '@outboundlens/contracts';
import { describeGraph } from '../../src/webview/src/graph/describe.ts';
import { installFlowStubs } from './flow-stubs.ts';
import classificationScan from './recorded/classification.json';
import {
  application,
  attribution,
  dependency,
  renderApp,
  section,
  setting,
  source,
  summary,
} from './view-fixtures.ts';

const API = application();
const DB = 'd'.repeat(32);
const WEB = 'e'.repeat(32);
const LOOSE = 'f'.repeat(32);
const SHARED = '9'.repeat(32);

const found = {
  applications: [API],
  dependencies: [
    dependency(DB, { category: 'database', product: 'sql-server' }),
    dependency(WEB, { status: 'inferred' }),
    dependency(LOOSE, { status: 'unresolved' }),
    dependency(SHARED),
  ],
  findings: [
    setting(),
    setting({ id: '2'.repeat(32), label: 'loose.invalid' }),
    setting({ id: '3'.repeat(32), label: 'shared.invalid' }),
  ],
  sourceFindings: [source()],
  attributions: [
    attribution(DB, [setting().id]),
    attribution(WEB, [source().id], { via: 'library', library: 'Shop.Data' }),
  ],
  unassigned: [
    {
      dependencyId: LOOSE,
      status: 'unattributed' as const,
      reason: 'no_owning_project' as const,
      findingIds: ['2'.repeat(32)] as [string],
    },
    {
      dependencyId: SHARED,
      status: 'shared' as const,
      reason: 'library_shared' as const,
      findingIds: ['3'.repeat(32)] as [string],
    },
  ],
} satisfies Partial<ScanResultsPayload>;

function shown(results: Partial<ScanResultsPayload> = found) {
  const app = renderApp('graph');
  app.status({ state: 'complete', summary });
  app.results(results);
  return app;
}

const node = (id: string): HTMLElement => {
  const element = document.querySelector<HTMLElement>(`.react-flow__node[data-id="${id}"]`);
  if (!element) throw new Error(`no node ${id}`);
  return element;
};
const nodes = (): Element[] => [...document.querySelectorAll('.react-flow__node')];
const view = (name: 'Graph' | 'List'): HTMLElement => screen.getByRole('button', { name });

describe('graph view', () => {
  beforeAll(installFlowStubs);
  afterEach(cleanup);

  it('shows the graph first', () => {
    shown();

    expect(view('Graph').getAttribute('aria-pressed')).toBe('true');
    expect(view('List').getAttribute('aria-pressed')).toBe('false');
    expect(nodes()).toHaveLength(5);
    expect(screen.queryByRole('region', { name: /^Applications/ })).toBeNull();
  });

  it('switches to the list and back', () => {
    shown();

    fireEvent.click(view('List'));

    expect(view('List').getAttribute('aria-pressed')).toBe('true');
    expect(section(/^Applications/)).toBeTruthy();
    expect(nodes()).toHaveLength(0);

    fireEvent.click(view('Graph'));

    expect(nodes()).toHaveLength(5);
  });

  it('says what a line means', () => {
    shown();

    expect(
      screen.getByText(
        'A line shows evidence found in your code or configuration. It does not show that the application calls the dependency.',
      ),
    ).toBeTruthy();
  });

  it('draws one node for each application and dependency found', () => {
    const recorded = classificationScan as unknown as ScanResultsPayload;
    const graph = describeGraph(recorded);

    shown(recorded);

    expect(
      nodes()
        .map((n) => n.getAttribute('data-id'))
        .sort(),
    ).toEqual([...graph.applications, ...graph.dependencies].map((n) => n.id).sort());
    expect(document.body.innerHTML).not.toContain('OUTBOUNDLENS_CANARY');
  });

  it('gives applications and dependencies different shapes, and says what each is', () => {
    shown();

    expect(node(API.id).querySelector('.graph-node-application')).not.toBeNull();
    expect(node(API.id).textContent).toContain('Shop.Api');
    expect(node(API.id).textContent).toContain('Web application or API');
    expect(node(DB).querySelector('.graph-node-dependency')).not.toBeNull();
    expect(node(DB).textContent).toContain(setting().label);
    expect(node(DB).textContent).toContain('Database · SQL Server');
  });

  it('marks shared, unattributed, inferred and unresolved dependencies in words', () => {
    shown();

    expect(node(SHARED).textContent).toContain('Shared');
    expect(node(LOOSE).textContent).toContain('Unattributed');
    expect(node(LOOSE).textContent).toContain('Unresolved');
    expect(node(WEB).textContent).toContain('Inferred');
    expect(node(DB).textContent).not.toMatch(/Shared|Unattributed|Inferred|Unresolved/);
  });

  it('draws an indirect line differently from a direct one', () => {
    shown();

    const line = (dependencyId: string): Element | null =>
      document.querySelector(`.react-flow__edge[data-id="${API.id} ${dependencyId}"]`);

    expect(document.querySelectorAll('.react-flow__edge')).toHaveLength(2);
    expect(line(DB)?.classList.contains('graph-line-direct')).toBe(true);
    expect(line(WEB)?.classList.contains('graph-line-indirect')).toBe(true);
  });

  it('shows a name that looks like markup as text', () => {
    const label = '<img src=x onerror=alert(1)>';
    shown({
      applications: [application({ name: label })],
      dependencies: [dependency(DB)],
      findings: [setting({ label })],
      attributions: [attribution(DB, [setting().id])],
    });

    expect(node(DB).textContent).toContain(label);
    expect(node(API.id).textContent).toContain(label);
    expect(document.querySelector('img')).toBeNull();
  });

  it('says why there is no graph when there is nothing to draw', () => {
    renderApp('graph');

    expect(screen.getByText('This workspace has not been scanned yet.')).toBeTruthy();
    expect(nodes()).toHaveLength(0);
  });

  it('keeps everything else reachable in the list', () => {
    shown({
      ...found,
      reviewProjects: [
        {
          id: '7'.repeat(32),
          name: 'Shop.Odd',
          workspaceFolder: 0,
          projectPath: 'src/Odd/Odd.csproj',
          reason: 'unknown_project_type',
        },
      ],
      diagnostics: [
        {
          severity: 'warning',
          code: 'scan.file_malformed',
          message: 'The file could not be parsed.',
          source: 'analyzer',
        },
      ],
    });

    fireEvent.click(view('List'));

    for (const name of [/^Shared/, /^Unattributed/, /^Projects needing review/, /^Problems/]) {
      expect(section(name)).toBeTruthy();
    }
  });
});
