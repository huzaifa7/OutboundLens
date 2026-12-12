import { act, screen } from '@testing-library/react';
import type { GraphViewPayload, ScanResultsPayload } from '@outboundlens/contracts';
import {
  application,
  attribution,
  dependency,
  renderApp,
  setting,
  summary,
} from './view-fixtures.ts';

/** A small graph used by the tests of moving around it. */
export const API = application();
export const WORKER = application({
  id: 'b'.repeat(32),
  name: 'Shop.Worker',
  kind: 'worker',
  rule: 'app.worker_sdk',
  projectPath: 'src/Shop.Worker/Shop.Worker.csproj',
});
/** A web address both applications use; the API only through a library. */
export const WEB = '1'.repeat(32);
/** A database only the API uses. */
export const DB = '2'.repeat(32);
/** A cache nobody can be shown to have. */
export const LOOSE = '3'.repeat(32);

const finding = (id: string, label: string) => setting({ id, label });

export const RESULTS = {
  applications: [API, WORKER],
  dependencies: [
    dependency(WEB),
    dependency(DB, { category: 'database', product: 'sql-server' }),
    dependency(LOOSE, { category: 'cache', status: 'unresolved' }),
  ],
  findings: [
    finding(WEB, 'alpha.invalid'),
    finding(DB, 'beta.invalid'),
    finding(LOOSE, 'gamma.invalid'),
  ],
  attributions: [
    attribution(WEB, [WEB], { via: 'library', library: 'Shop.Client' }),
    attribution(WEB, [WEB], { applicationId: WORKER.id }),
    attribution(DB, [DB]),
  ],
  unassigned: [
    {
      dependencyId: LOOSE,
      status: 'unattributed' as const,
      reason: 'no_owning_project' as const,
      findingIds: [LOOSE] as [string],
    },
  ],
} satisfies Partial<ScanResultsPayload>;

export function showGraph(saved?: GraphViewPayload) {
  const app = renderApp('graph');
  if (saved) {
    act(() => {
      app.vscode.deliver({ protocolVersion: '1.8', type: 'host/graphView', payload: saved });
    });
  }
  app.status({ state: 'complete', summary });
  app.results(RESULTS);
  return app;
}

/** The focusable part of a node. */
export function node(id: string): HTMLElement {
  const element = document.querySelector<HTMLElement>(
    `.react-flow__node[data-id="${id}"] .graph-node`,
  );
  if (!element) throw new Error(`no node ${id}`);
  return element;
}

export const wrapper = (id: string): Element => {
  const element = node(id).closest('.react-flow__node');
  if (!element) throw new Error(`no node ${id}`);
  return element;
};

export const button = (name: string): HTMLElement => screen.getByRole('button', { name });

export const saves = (app: ReturnType<typeof showGraph>): GraphViewPayload[] =>
  app.vscode
    .ofType('webview/saveGraphView')
    .map((m) => (m as { payload: GraphViewPayload }).payload);
