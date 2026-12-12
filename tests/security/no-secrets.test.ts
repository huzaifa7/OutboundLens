import { describe, expect, it } from 'vitest';
import {
  PROTOCOL_VERSION,
  type ConfigurationFinding,
  type ScanResultsPayload,
  type SourceFinding,
  type WebviewMessage,
} from '@outboundlens/contracts';
import type {
  ScanHandlers,
  ScanOutcome,
} from '../../src/extension/src/analyzer/analyzer-client.ts';
import { analyzerDiagnostic } from '../../src/extension/src/analyzer/diagnostics.ts';
import { Logger } from '../../src/extension/src/logging/logger.ts';
import { createRedactor } from '../../src/extension/src/logging/redactor.ts';
import { GraphViewStore } from '../../src/extension/src/panel/graph-view-store.ts';
import { HostSession } from '../../src/extension/src/panel/host-session.ts';
import { MessageRouter } from '../../src/extension/src/panel/message-router.ts';
import { ScanController } from '../../src/extension/src/scan/scan-controller.ts';
import { CANARY_VALUE, findSecretPiece, piecesOf } from '../editor-support/canary.ts';
import { Collector } from './collect.ts';

/** More planted secrets, each a different shape (research R5). */
const SECRETS = [
  CANARY_VALUE,
  'OUTBOUNDLENS_CANARY_CONNECTION_7a1d',
  'OUTBOUNDLENS_CANARY_LITERAL_c04e',
  'OUTBOUNDLENS_CANARY_FILENAME_52b9',
  'OUTBOUNDLENS_CANARY_DIAGNOSTIC_e8f3',
];

const finding = (line: number): ConfigurationFinding => ({
  id: '0123456789abcdef0123456789abcdef',
  status: 'confirmed',
  kind: 'connection_string',
  label: 'orders-db.invalid/Orders',
  // As the analyzer sends it: masked.
  maskedValue: 'Server=orders-db.invalid;Database=Orders;Password=***',
  location: { filePath: 'src/Api/appsettings.json', line, column: 3 },
  workspaceFolder: 0,
  configKeyPath: 'ConnectionStrings:OrdersDb',
  isLocal: false,
  isGitIgnored: false,
});

const sourceFinding = (line: number): SourceFinding => ({
  id: '1123456789abcdef0123456789abcdef',
  status: 'confirmed',
  category: 'http-api',
  literalType: 'web_address',
  label: 'orders.invalid',
  maskedValue: 'https://orders.invalid/v1',
  patternId: 'http.baseAddress',
  api: 'HttpClient.BaseAddress',
  location: { filePath: 'src/Api/Orders.cs', line, column: 5 },
  workspaceFolder: 0,
  isLocal: false,
  isGitIgnored: false,
});

const summary = {
  state: 'complete' as const,
  configFilesFound: 1,
  filesAnalysed: 2,
  filesSkipped: 0,
  filesFailed: 0,
  findingCount: 2,
  diagnosticCount: 0,
  durationMs: 12,
};

interface Run {
  handlers: ScanHandlers;
  finish(outcome: ScanOutcome): void;
  fail(error: unknown): void;
}

/** The real controller, router, session and logger, with a fake analyzer and a collector over all of it. */
function setup() {
  const collector = new Collector();
  const logger = new Logger(
    collector.logSink(),
    // As the extension builds it: the environment's values are masked wherever they appear.
    createRedactor({ environmentValues: SECRETS }),
  );
  const runs: Run[] = [];
  const controller = new ScanController({
    analyzer: {
      scan: (_paths, handlers) =>
        new Promise<ScanOutcome>((resolve, reject) => {
          runs.push({ handlers, finish: resolve, fail: reject });
        }),
    },
    workspaceFolders: () => [{ name: 'shop', path: '/work/shop' }],
    logger,
    onDiagnostic: (diagnostic) => {
      collector.record('diagnostic', diagnostic);
    },
  });
  const graphView = new GraphViewStore();
  const session = new HostSession({
    analyzer: {
      health: () => Promise.resolve({ ok: true, health: undefined as never, durationMs: 1 }),
    },
    scan: controller,
    sourceOpener: { open: () => Promise.resolve() },
    graphView,
    logger,
    onDiagnostic: (diagnostic) => {
      collector.record('diagnostic', diagnostic);
    },
  });
  session.attach((message: WebviewMessage) => {
    collector.record('message-to-panel', message);
    if (message.type === 'host/scanStatus') collector.record('status', message.payload);
    return true;
  });
  const router = new MessageRouter(session, logger);
  const send = (type: string, payload: unknown): void => {
    const raw = { protocolVersion: PROTOCOL_VERSION, type, payload };
    // Only what the host accepts counts as sent: the secret in a refused message is the test's own input.
    if (router.route(raw).accepted) collector.record('message-to-host', raw);
  };
  const run = (index: number): Run => {
    const found = runs[index];
    if (!found) throw new Error(`scan ${String(index)} was not started`);
    return found;
  };
  return { collector, logger, controller, session, graphView, send, run };
}

type Setup = ReturnType<typeof setup>;

/** The analyzer's stderr in several shapes, each with a secret in it. */
function stderrWithSecrets(logger: Logger): void {
  const [first = '', second = '', third = '', fourth = '', fifth = ''] = SECRETS;
  logger.analyzerStderr(`failed for Password=${first}`);
  logger.analyzerStderr(JSON.stringify({ level: 'error', event: 'x', fields: { detail: second } }));
  logger.analyzerStderr(`connect https://user:${third}@host.invalid/?token=${third}`);
  logger.analyzerStderr(`Server=a.invalid;Database=b;User Id=u;Password=${fourth};`);
  logger.analyzerStderr(`plain text mentioning ${fifth} directly`);
}

function assertNoSecret(setupResult: Setup, when: string): void {
  for (const secret of SECRETS) {
    const leaks = setupResult.collector.leaks(secret);
    expect(
      leaks.map((item) => `${item.source}: ${item.text.slice(0, 120)}`),
      `${when}: a piece of ${secret} was found`,
    ).toEqual([]);
  }
}

describe('no secret, whole or in part, reaches anything shown, sent, logged or held (FR-010)', () => {
  it('finds a planted secret in any place, so a clean result means something', () => {
    const { collector } = setup();
    collector.record('log', `x ${SECRETS[1]?.slice(6, 20) ?? ''} y`);
    expect(collector.leaks(SECRETS[1])).toHaveLength(1);
  });

  it('holds across a successful scan', async () => {
    const s = setup();
    const done = s.controller.start();
    stderrWithSecrets(s.logger);
    s.run(0).handlers.batch({
      findings: [finding(1)],
      sourceFindings: [sourceFinding(2)],
      diagnostics: [],
    });
    s.run(0).finish({ kind: 'completed', summary });
    await done;

    expect(s.collector.count('message-to-panel')).toBeGreaterThan(2);
    assertNoSecret(s, 'after success');
  });

  it('holds across a failure, with the error text carrying a secret', async () => {
    const s = setup();
    const done = s.controller.start();
    stderrWithSecrets(s.logger);
    s.run(0).fail(new Error(`spawn failed for ${SECRETS[0] ?? ''} and ${SECRETS[4] ?? ''}`));
    await done;

    expect(s.controller.status().state).toBe('failed');
    assertNoSecret(s, 'after a thrown error');
  });

  it('holds across a failure the analyzer reports', async () => {
    const s = setup();
    const done = s.controller.start();
    s.run(0).finish({ kind: 'failed', diagnostic: analyzerDiagnostic('analyzer.exit_nonzero') });
    await done;

    assertNoSecret(s, 'after a reported failure');
    expect(s.collector.count('diagnostic')).toBeGreaterThan(0);
  });

  it('holds across a cancel', async () => {
    const s = setup();
    const done = s.controller.start();
    s.run(0).handlers.batch({ findings: [finding(1)], sourceFindings: [], diagnostics: [] });
    s.send('webview/cancelScan', {});
    s.run(0).finish({ kind: 'cancelled' });
    await done;

    assertNoSecret(s, 'after a cancel');
  });

  it('holds across a retry after a failure', async () => {
    const s = setup();
    const first = s.controller.start();
    s.run(0).fail(new Error(String(SECRETS[2])));
    await first;
    const second = s.controller.start();
    stderrWithSecrets(s.logger);
    s.run(1).handlers.batch({ findings: [finding(1)], sourceFindings: [], diagnostics: [] });
    s.run(1).finish({ kind: 'completed', summary });
    await second;

    assertNoSecret(s, 'after a retry');
  });

  it('holds across a change during a scan', async () => {
    const s = setup();
    const done = s.controller.start();
    s.controller.markOutOfDate();
    s.run(0).handlers.batch({ findings: [finding(1)], sourceFindings: [], diagnostics: [] });
    s.run(0).finish({ kind: 'completed', summary });
    await done;

    expect(s.controller.status().outOfDate).toBe(true);
    assertNoSecret(s, 'after a change during a scan');
  });

  it('holds in the remembered view, which keeps ids, positions and filters only', async () => {
    const s = setup();
    const done = s.controller.start();
    s.run(0).handlers.batch({ findings: [finding(1)], sourceFindings: [], diagnostics: [] });
    s.run(0).finish({ kind: 'completed', summary });
    await done;
    s.send('webview/saveGraphView', {
      view: 'graph',
      selectedId: finding(1).id,
      moved: [{ id: finding(1).id, x: 10, y: 20 }],
      filters: { categories: ['database'], excludeUnclassified: true },
    });

    s.collector.record('remembered-view', s.graphView.get());
    expect(s.graphView.get().selectedId).toBe(finding(1).id);
    assertNoSecret(s, 'in the remembered view');
  });

  it('holds in the results held and sent, which carry only masked values', async () => {
    const s = setup();
    const done = s.controller.start();
    s.run(0).handlers.batch({
      findings: [finding(1)],
      sourceFindings: [sourceFinding(2)],
      diagnostics: [],
    });
    s.run(0).finish({ kind: 'completed', summary });
    await done;

    const held: ScanResultsPayload = s.controller.results();
    s.collector.record('message-to-panel', held);
    expect(held.findings[0]?.maskedValue).toContain('Password=***');
    assertNoSecret(s, 'in the held results');
  });

  it('writes nothing about a rejected message beyond its type and reason', () => {
    const s = setup();
    for (const secret of SECRETS) {
      s.send('webview/exec', { cmd: secret });
      s.send('webview/ready', { token: secret });
    }
    expect(s.collector.count('log')).toBeGreaterThan(0);
    assertNoSecret(s, 'after rejected messages');
  });
});

describe('the search for a piece of a secret', () => {
  it('catches a secret cut by truncation or split by masking', () => {
    for (const secret of SECRETS) {
      for (const piece of piecesOf(secret).slice(-3)) {
        expect(findSecretPiece(`...${piece}...`, secret)).toBeDefined();
      }
    }
  });
});

/**
 * Each class of sensitive value the logger masks (FR-025), on its own: no environment value is given
 * to the redactor here, so a class is held only by its own rule. The weakening drill found that
 * stopping one rule failed nothing, because the environment masking covered the planted values.
 */
describe('each class of sensitive value is masked by its own rule before it is logged', () => {
  const CLASSES: readonly [string, string, string][] = [
    ['a value under a credential-named key', 'OUTBOUNDLENS_CANARY_KEYED_91ab', 'password'],
    [
      'user information in a web address',
      'OUTBOUNDLENS_CANARY_USERINFO_77ef',
      'https://user:OUTBOUNDLENS_CANARY_USERINFO_77ef@host.invalid/orders',
    ],
    [
      'a query string on a web address',
      'OUTBOUNDLENS_CANARY_QUERY_21a0',
      'https://host.invalid/orders?sig=OUTBOUNDLENS_CANARY_QUERY_21a0',
    ],
    [
      'a connection string',
      'OUTBOUNDLENS_CANARY_CONNECTION_90b2',
      'Server=db.invalid;Database=Orders;User Id=sa;Pwd=OUTBOUNDLENS_CANARY_CONNECTION_90b2;',
    ],
    [
      'a value assigned to a credential-named setting',
      'OUTBOUNDLENS_CANARY_ASSIGNED_5c3d',
      'failed with token=OUTBOUNDLENS_CANARY_ASSIGNED_5c3d',
    ],
    [
      'raw multi-line content',
      'OUTBOUNDLENS_CANARY_MULTILINE_a4e8',
      'first line\nOUTBOUNDLENS_CANARY_MULTILINE_a4e8\nthird line',
    ],
  ];

  it.each(CLASSES)('masks %s', (_name, secret, input) => {
    const collector = new Collector();
    const logger = new Logger(collector.logSink(), createRedactor());
    if (input === 'password') {
      logger.info('scan.detail', { password: secret });
    } else {
      logger.info('scan.detail', { detail: input });
      logger.analyzerStderr(input);
    }
    expect(collector.all.length).toBeGreaterThan(0);
    expect(
      collector.leaks(secret).map((item) => item.text.slice(0, 100)),
      `a piece of ${secret} was logged`,
    ).toEqual([]);
  });
});
