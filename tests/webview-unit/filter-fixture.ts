import { act } from '@testing-library/react';
import type { Attribution, GraphViewPayload, ScanResultsPayload } from '@outboundlens/contracts';
import { describeGraph } from '../../src/webview/src/graph/describe.ts';
import {
  application,
  attribution,
  dependency,
  setting,
  source,
  renderApp,
} from './view-fixtures.ts';

/**
 * Results for the tests of search and filters (F7). Built in code, so that each case the filters
 * have to tell apart is present exactly once and the tests can name it. Everything a person could
 * search for is here as it is displayed: masked, and never a value the analyzer withheld.
 */
const hex = (n: number): string => n.toString(16).padStart(32, '0');

export const APP = {
  api: application({ id: hex(0xa1), name: 'Shop.Api' }),
  worker: application({
    id: hex(0xa2),
    name: 'Shop.Worker',
    kind: 'worker',
    rule: 'app.worker_sdk',
    projectPath: 'src/Shop.Worker/Shop.Worker.csproj',
  }),
  /** An application with no dependencies at all. */
  idle: application({
    id: hex(0xa3),
    name: 'Shop.Idle',
    kind: 'console',
    rule: 'app.exe',
    projectPath: 'src/Shop.Idle/Shop.Idle.csproj',
  }),
};

export const DEP = {
  /** HTTP/API, in two applications and in two files. */
  web: hex(0xd1),
  /** A database whose address holds a masked password. */
  db: hex(0xd2),
  messaging: hex(0xd3),
  cache: hex(0xd4),
  storage: hex(0xd5),
  /** Other / Unclassified, with an address, owned by one application. */
  terms: hex(0xd6),
  /** Other / Unclassified, unresolved, with no address, owned by none. */
  loose: hex(0xd7),
  /** Looks the same as `web` (same name), but is another dependency in another file. */
  twin: hex(0xd8),
  /** A database no one application can be shown to have. */
  shared: hex(0xd9),
};

/** A configuration finding that attribution has said nothing about. */
export const PENDING = hex(0xe1);

const found = (id: string, over: Parameters<typeof setting>[0] = {}) => setting({ id, ...over });

export const RESULTS = {
  applications: [APP.api, APP.worker, APP.idle],
  dependencies: [
    dependency(DEP.web),
    dependency(DEP.db, { category: 'database', product: 'sql-server' }),
    dependency(DEP.messaging, { category: 'messaging', product: 'rabbitmq' }),
    dependency(DEP.cache, { category: 'cache', product: 'redis' }),
    dependency(DEP.storage, { category: 'storage', product: 'azure-blob' }),
    dependency(DEP.terms, { category: 'other' }),
    dependency(DEP.loose, { category: 'other', status: 'unresolved' }),
    dependency(DEP.twin),
    dependency(DEP.shared, { category: 'database' }),
  ],
  findings: [
    found(DEP.web, {
      label: 'alpha.example.invalid',
      maskedValue: 'https://alpha.example.invalid/v1',
      kind: 'web_address',
      location: { filePath: 'src/Api/appsettings.json', line: 4 },
    }),
    found(hex(0xf1), {
      label: 'alpha.example.invalid',
      maskedValue: 'https://alpha.example.invalid/v1',
      kind: 'web_address',
      location: { filePath: 'src/Worker/appsettings.json', line: 9 },
    }),
    found(DEP.db, {
      label: 'orders-db.invalid/Orders',
      maskedValue: 'Server=orders-db.invalid;Database=Orders;Password=***',
      location: { filePath: 'src/Api/Data/Orders.json', line: 7 },
    }),
    found(DEP.messaging, {
      label: 'bus.example.invalid',
      maskedValue: 'amqp://bus.example.invalid:5672',
      kind: 'broker_address',
      location: { filePath: 'src/Worker/Queue.json', line: 3 },
    }),
    found(DEP.cache, {
      label: 'cache.example.invalid',
      maskedValue: 'cache.example.invalid:6380',
      kind: 'host_port',
      // Differs from the path of `db`'s evidence only in letter case.
      location: { filePath: 'src/API/data/orders.json', line: 2 },
    }),
    found(DEP.storage, {
      label: 'files.example.invalid',
      maskedValue: 'https://files.example.invalid/blobs',
      kind: 'storage_endpoint',
      location: { filePath: 'src/Worker/Storage.json', line: 5 },
    }),
    found(DEP.terms, {
      label: 'terms.example.invalid',
      maskedValue: 'https://terms.example.invalid/legal',
      kind: 'web_address',
      location: { filePath: 'src/Api/Terms.json', line: 1 },
    }),
    found(DEP.loose, {
      status: 'unresolved',
      kind: 'unknown',
      label: 'LOOSE_URL',
      maskedValue: '',
      references: [{ type: 'environment_variable', name: 'LOOSE_URL' }],
      location: { filePath: 'loose/appsettings.json', line: 1 },
    }),
    found(DEP.twin, {
      label: 'alpha.example.invalid',
      maskedValue: 'https://alpha.example.invalid/v2',
      kind: 'web_address',
      location: { filePath: 'src/Worker/Other.json', line: 6 },
    }),
    found(DEP.shared, {
      label: 'shared-db.invalid/Shared',
      maskedValue: 'Server=shared-db.invalid;Database=Shared',
      location: { filePath: 'lib/Shared/appsettings.json', line: 2 },
    }),
    found(PENDING, {
      label: 'pending.example.invalid',
      maskedValue: 'https://pending.example.invalid',
      kind: 'web_address',
      location: { filePath: 'src/Api/pending.json', line: 1 },
    }),
  ],
  sourceFindings: [
    source({
      id: hex(0xf2),
      label: 'alpha.example.invalid',
      maskedValue: 'https://alpha.example.invalid/v1',
      location: { filePath: 'src/Api/Clients/AlphaClient.cs', line: 21, column: 1 },
    }),
  ],
  attributions: [
    attribution(DEP.web, [DEP.web, hex(0xf2)], { applicationId: APP.api.id }),
    attribution(DEP.web, [hex(0xf1)], { applicationId: APP.worker.id }),
    attribution(DEP.db, [DEP.db], { applicationId: APP.api.id }),
    attribution(DEP.messaging, [DEP.messaging], { applicationId: APP.worker.id }),
    attribution(DEP.cache, [DEP.cache], { applicationId: APP.api.id }),
    attribution(DEP.storage, [DEP.storage], { applicationId: APP.worker.id }),
    attribution(DEP.terms, [DEP.terms], { applicationId: APP.api.id }),
    attribution(DEP.twin, [DEP.twin], { applicationId: APP.worker.id }),
  ] satisfies Attribution[],
  unassigned: [
    {
      dependencyId: DEP.loose,
      status: 'unattributed' as const,
      reason: 'no_owning_project' as const,
      findingIds: [DEP.loose] as [string],
    },
    {
      dependencyId: DEP.shared,
      status: 'shared' as const,
      reason: 'library_shared' as const,
      findingIds: [DEP.shared] as [string],
    },
  ],
} satisfies Partial<ScanResultsPayload>;

/** What `App` is given, as one scan result message's payload. */
export const payload = (): Partial<ScanResultsPayload> => RESULTS;

/** The graph these results describe, for the tests of the pure functions. */
export const graph = () => describeGraph({ ...RESULTS, unassigned: RESULTS.unassigned });

/** Gives the app these results. */
export function showResults(
  app: ReturnType<typeof renderApp>,
  results: Partial<ScanResultsPayload> = RESULTS,
): void {
  app.status({
    state: 'complete',
    summary: {
      state: 'complete',
      applicationCount: 3,
      configFilesFound: 9,
      sourceFilesFound: 1,
      filesAnalysed: 10,
      filesSkipped: 0,
      filesFailed: 0,
      findingCount: 12,
      diagnosticCount: 0,
      durationMs: 10,
    },
  });
  app.results(results);
}

/** The panel with these results, as the host would have it after a scan, and optionally a saved view. */
export function showFilterResults(view: 'graph' | 'list', saved?: GraphViewPayload) {
  const app = renderApp(view);
  if (saved) {
    act(() => {
      app.vscode.deliver({ protocolVersion: '1.7', type: 'host/graphView', payload: saved });
    });
  }
  showResults(app);
  return app;
}

/** What the panel has asked the host to remember, in order. */
export const filterSaves = (app: ReturnType<typeof renderApp>): GraphViewPayload[] =>
  app.vscode
    .ofType('webview/saveGraphView')
    .map((message) => (message as { payload: GraphViewPayload }).payload);

/** The ids of the nodes React Flow has been given. */
export const nodeIds = (): string[] =>
  [...document.querySelectorAll('.react-flow__node')].map(
    (element) => element.getAttribute('data-id') ?? '',
  );

/** The focusable part of a node, which is not there while the filters hide the node. */
export function filterNode(id: string): HTMLElement {
  const element = document.querySelector<HTMLElement>(
    `.react-flow__node[data-id="${id}"] .graph-node`,
  );
  if (!element) throw new Error(`no node ${id}`);
  return element;
}
