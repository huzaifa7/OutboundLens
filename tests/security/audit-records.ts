/**
 * The audit as data (research R1, data-model.md `Audit record`): one record for each kind of message
 * and one for each place untrusted text is shown. `inventory.test.ts` fails when a message in the
 * schema, or a file in the panel, has no record, or when a record names a test that does not exist.
 */

export interface Proof {
  /** The test file, from the repository root. */
  readonly file: string;
  /** Text that appears in the test's title in that file. */
  readonly test: string;
}

export interface MessageRecord {
  readonly kind: 'message';
  readonly id: string;
  /** The `title` of the message in `webview-message.schema.json`. */
  readonly title: string;
  readonly direction: 'panel-to-host' | 'host-to-panel';
  readonly source: string;
  readonly madeSafeBy: string;
  readonly provedBy: readonly Proof[];
  readonly notChecked: string;
}

export interface SinkRecord {
  readonly kind: 'text-sink';
  readonly id: string;
  /** Panel files (relative to `src/webview/src`) that draw or speak this text. */
  readonly files: readonly string[];
  readonly source: string;
  readonly madeSafeBy: string;
  readonly provedBy: readonly Proof[];
  readonly notChecked: string;
}

export type AuditRecord = MessageRecord | SinkRecord;

const ROUTER = 'tests/security/messages-both-ways.test.ts';
const RENDER = 'tests/security/render-hostile.test.tsx';
const ROUTER_UNIT = 'tests/extension-unit/message-router.test.ts';

const toHost: Proof = { file: ROUTER, test: 'panel to host: the router refuses every mutant' };
const toPanel: Proof = { file: ROUTER, test: 'host to panel: the panel refuses every mutant' };
const routed: Proof = { file: ROUTER_UNIT, test: 'routes each allowed message to its handler' };
const delivered: Proof = {
  file: 'tests/webview-unit/bridge.test.ts',
  test: 'delivers valid Host → Webview messages to subscribers',
};
const SCHEMA = 'the shape check against the schema, the type allow-list and the version check';
const SIZE = `${SCHEMA}, and the 1 MiB size ceiling`;

const fromPanel = (
  title: string,
  source: string,
  extra: readonly Proof[] = [],
  madeSafeBy = SIZE,
  notChecked = '',
): MessageRecord => ({
  kind: 'message',
  id: `msg.${title}`,
  title,
  direction: 'panel-to-host',
  source,
  madeSafeBy,
  provedBy: [toHost, routed, ...extra],
  notChecked,
});

const fromHost = (
  title: string,
  source: string,
  extra: readonly Proof[] = [],
  notChecked = '',
): MessageRecord => ({
  kind: 'message',
  id: `msg.${title}`,
  title,
  direction: 'host-to-panel',
  source,
  madeSafeBy: `${SCHEMA}, in the panel's own checker; no size ceiling (the host builds these)`,
  provedBy: [toPanel, delivered, ...extra],
  notChecked,
});

export const AUDIT_RECORDS: readonly AuditRecord[] = [
  fromPanel('WebviewReady', 'The panel, announcing it has loaded; no data'),
  fromPanel('WebviewPong', 'The panel, answering a ping with its nonce'),
  fromPanel('WebviewRequestAnalyzerHealth', 'The panel, asking for the analyzer check; no data'),
  fromPanel(
    'WebviewRequestScan',
    'The panel, asking for a scan; carries no path (the host chooses)',
  ),
  fromPanel('WebviewCancelScan', 'The panel, asking to stop a scan; no data'),
  fromPanel(
    'WebviewOpenSource',
    'The panel, naming a finding id to open; no path or line (the host looks them up)',
    [{ file: 'tests/extension-unit/open-source.test.ts', test: 'no longer available' }],
  ),
  fromPanel(
    'WebviewSaveGraphView',
    'The panel, with the view to remember: ids, positions, filters, search text (at most 500 characters)',
    [{ file: ROUTER_UNIT, test: 'rejects a graph view that is not as agreed' }],
  ),
  fromHost('HostPing', 'The host, with a nonce to return'),
  fromHost('HostAnalyzerHealth', 'The host, with the analyzer check result or a diagnostic'),
  fromHost('HostScanStatus', 'The host, with the scan state, progress, summary or a diagnostic'),
  fromHost(
    'HostScanResults',
    'The host, with the results the analyzer found in the repository (untrusted text in many fields)',
    [{ file: RENDER, test: 'draws the same elements and attribute names as its benign twin' }],
  ),
  fromHost('HostGraphView', 'The host, with the remembered graph view'),

  {
    kind: 'text-sink',
    id: 'show.graph.nodes',
    files: ['graph/Nodes.tsx', 'graph/GraphCanvas.tsx', 'graph/GraphView.tsx', 'graph/arrange.ts'],
    source: 'Dependency labels, application names, library names from the repository',
    madeSafeBy: 'plain-text rendering (React text children, no markup)',
    provedBy: [
      { file: RENDER, test: 'draws the same elements and attribute names as its benign twin' },
      { file: RENDER, test: 'adds no element, handler, link or style from data' },
    ],
    notChecked: '',
  },
  {
    kind: 'text-sink',
    id: 'show.graph.lines-and-legend',
    files: ['graph/Legend.tsx'],
    source: 'Fixed words only; line meanings come from the product',
    madeSafeBy: 'no repository text is shown',
    provedBy: [{ file: RENDER, test: 'adds no element, handler, link or style from data' }],
    notChecked: '',
  },
  {
    kind: 'text-sink',
    id: 'show.list',
    files: [
      'results/ApplicationsView.tsx',
      'results/DependencyEntry.tsx',
      'results/ResultsList.tsx',
      'results/organise.ts',
      'results/text.ts',
    ],
    source: 'Application names, dependency labels, library names, setting names and paths',
    madeSafeBy: 'plain-text rendering',
    provedBy: [
      { file: RENDER, test: 'draws the same elements and attribute names as its benign twin' },
      { file: RENDER, test: 'has the text of %s as text' },
    ],
    notChecked: '',
  },
  {
    kind: 'text-sink',
    id: 'show.review',
    files: ['results/reasons.ts'],
    source: 'Names and paths of projects needing review',
    madeSafeBy: 'plain-text rendering; the reasons are fixed words',
    provedBy: [{ file: RENDER, test: 'has the text of %s as text' }],
    notChecked: '',
  },
  {
    kind: 'text-sink',
    id: 'show.inspector',
    files: [
      'graph/Inspector.tsx',
      'graph/inspect.ts',
      'graph/inspector-focus.ts',
      'results/evidence-text.ts',
    ],
    source:
      'Masked values, setting paths, file paths, source strings, containing types and members',
    madeSafeBy: 'plain-text rendering of masked values; the value is masked by the analyzer first',
    provedBy: [
      { file: RENDER, test: 'draws the same elements and attribute names as its benign twin' },
      { file: RENDER, test: 'has the text of %s as text' },
    ],
    notChecked: '',
  },
  {
    kind: 'text-sink',
    id: 'show.status-and-notice',
    files: ['results/scan-state.ts', 'graph/PanelMessage.tsx', 'App.tsx', 'main.tsx'],
    source:
      'Scan state, progress, diagnostic messages, the out-of-date notice, the time of the scan',
    madeSafeBy: 'plain-text rendering; one live region announces each change',
    provedBy: [
      { file: RENDER, test: 'draws the same elements and attribute names as its benign twin' },
      { file: RENDER, test: 'adds no element, handler, link or style from data' },
    ],
    notChecked: '',
  },
  {
    kind: 'text-sink',
    id: 'show.spoken',
    files: ['graph/describe.ts', 'graph/spoken.ts', 'graph/navigate.ts'],
    source: 'The descriptions read aloud for nodes, built from labels and counts',
    madeSafeBy: 'plain strings given to `aria-label`; never markup',
    provedBy: [{ file: RENDER, test: 'has the text of %s as text' }],
    notChecked:
      'What a real screen reader says is not checked here; no manual pass results are recorded (T045).',
  },
  {
    kind: 'text-sink',
    id: 'show.filter-and-search',
    files: [
      'graph/FilterBar.tsx',
      'graph/filters.ts',
      'graph/SelectionBar.tsx',
      'graph/Toolbar.tsx',
    ],
    source: "The developer's own search text, and a hostile one from a held view",
    madeSafeBy: 'a controlled text field; shown as a value, never as markup',
    provedBy: [
      { file: RENDER, test: 'draws the same elements and attribute names as its benign twin' },
    ],
    notChecked: '',
  },
  {
    kind: 'text-sink',
    id: 'show.folder-name',
    files: [],
    source: 'The workspace folder name',
    madeSafeBy: 'plain-text rendering',
    provedBy: [{ file: RENDER, test: 'has the text of %s as text' }],
    notChecked: '',
  },
  {
    kind: 'text-sink',
    id: 'show.log',
    files: [],
    source: 'Log lines (host side): types, ids and reason codes only',
    madeSafeBy: 'metadata-only logging and the redactor',
    provedBy: [
      { file: ROUTER_UNIT, test: 'logging type and reason only' },
      { file: ROUTER, test: 'panel to host: the router refuses every mutant' },
    ],
    notChecked: '',
  },
];

/**
 * Panel files that show no text from the repository, each with the reason. Any other panel file must
 * be named by a `text-sink` record, so a new file cannot be added without being audited.
 */
export const NO_UNTRUSTED_TEXT: Readonly<Record<string, string>> = {
  'bridge.ts': 'the message checker; carries messages, draws nothing',
  'assets.d.ts': 'type declarations',
  'graph/actions.ts': 'sends messages built from ids and fixed values',
  'graph/opening.ts': 'chooses how to open a file; no text',
  'graph/panel-state.ts': 'chooses which fixed message to show',
  'graph/view-state.ts': 'the remembered view: ids, numbers and the search text field',
};
