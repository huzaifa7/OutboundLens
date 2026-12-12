import { describe, expect, it, vi } from 'vitest';
import {
  validateWebviewMessage,
  type HealthResult,
  type HostPing,
  type WebviewMessage,
} from '@outboundlens/contracts';
import { GraphViewStore } from '../../src/extension/src/panel/graph-view-store.ts';
import { HostSession } from '../../src/extension/src/panel/host-session.ts';
import { ScanController } from '../../src/extension/src/scan/scan-controller.ts';
import type {
  HealthOutcome,
  ScanHandlers,
} from '../../src/extension/src/analyzer/analyzer-client.ts';
import { Logger } from '../../src/extension/src/logging/logger.ts';
import { createRedactor } from '../../src/extension/src/logging/redactor.ts';
import { attributionRecords } from './fakes/attribution-records.ts';

const ID = '6f1c2b4e-8a1d-4a53-9a0e-2d6f0e7b9c11';
const health: HealthResult = {
  status: 'ok',
  placeholder: true,
  analyzerVersion: '0.1.0',
  runtimeVersion: '10.0.15',
  supportedProtocolVersions: ['1.0'],
  capabilities: [],
};

function setup(
  outcome: HealthOutcome = { ok: true, health, durationMs: 5 },
  folders = [{ name: 'shop', path: '/work/shop' }],
) {
  const logs: string[] = [];
  const push = (line: string): void => {
    logs.push(line);
  };
  const posted: WebviewMessage[] = [];
  const onDiagnostic = vi.fn();
  const openSource = vi.fn(() => Promise.resolve());
  const logger = new Logger(
    { trace: push, debug: push, info: push, warn: push, error: push },
    createRedactor(),
  );
  const scanned: string[][] = [];
  const handlers: ScanHandlers[] = [];
  const scan = new ScanController({
    analyzer: {
      scan: (paths, received) => {
        scanned.push(paths);
        handlers.push(received);
        return new Promise(() => undefined);
      },
    },
    workspaceFolders: () => folders,
    logger,
  });
  const graphView = new GraphViewStore();
  const session = new HostSession({
    analyzer: { health: () => Promise.resolve(outcome) },
    scan,
    sourceOpener: { open: openSource },
    graphView,
    logger,
    onDiagnostic,
    newId: () => ID,
    newNonce: () => 'nonce-nonce-nonce-nonce',
  });
  session.attach((message) => {
    posted.push(message);
  });
  return { session, posted, logs, onDiagnostic, openSource, scan, scanned, handlers, graphView };
}

describe('HostSession', () => {
  const saved = {
    protocolVersion: '1.8',
    type: 'webview/saveGraphView' as const,
    payload: {
      view: 'list' as const,
      selectedId: 'a'.repeat(32),
      moved: [{ id: 'a'.repeat(32), x: 120, y: 40 }],
    },
  };

  it('gives the Webview back the graph view it saved, before the results', () => {
    const { session, posted } = setup();
    session.saveGraphView(saved);

    session.ready();

    expect(posted[0]).toEqual({
      protocolVersion: '1.8',
      type: 'host/graphView',
      payload: saved.payload,
    });
    expect(posted.map((m) => m.type)).toEqual([
      'host/graphView',
      'host/scanStatus',
      'host/scanResults',
    ]);
    expect(posted.every((m) => validateWebviewMessage(m))).toBe(true);
  });

  it('writes nothing about the saved view to the log', () => {
    const { session, logs } = setup();

    session.saveGraphView(saved);
    session.ready();

    expect(logs.join('\n')).not.toContain('a'.repeat(32));
  });

  describe('the filters in the graph view (F7, FR-016)', () => {
    const filtered = {
      ...saved,
      protocolVersion: '1.8',
      payload: {
        ...saved.payload,
        filters: {
          categories: ['database'] as ['database'],
          excludeUnclassified: true,
          search: 'orders-api-SECRETISH',
        },
      },
    };

    it('gives the Webview back the filters it saved', () => {
      const { session, posted } = setup();
      session.saveGraphView(filtered);

      session.ready();

      expect(posted[0]).toEqual({
        protocolVersion: '1.8',
        type: 'host/graphView',
        payload: filtered.payload,
      });
      expect(posted.every((m) => validateWebviewMessage(m))).toBe(true);
    });

    it('keeps them when the Webview is ready again, as when the panel is reopened', () => {
      const { session, posted } = setup();
      session.saveGraphView(filtered);

      session.ready();
      session.ready();

      const views = posted.filter((m) => m.type === 'host/graphView');
      expect(views.map((m) => m.payload)).toEqual([filtered.payload, filtered.payload]);
    });

    it('forgets them with the rest of the view when there is no folder to scan', () => {
      const { session, graphView } = setup(undefined, []);
      session.saveGraphView(filtered);

      session.requestScan();

      expect(graphView.get()).toEqual({ view: 'graph', moved: [] });
    });

    it('keeps them when a scan for the same workspace starts', () => {
      const { session, graphView } = setup();
      session.saveGraphView(filtered);

      session.requestScan();

      expect(graphView.get()).toEqual(filtered.payload);
    });

    it('writes nothing of them to the log', () => {
      const { session, logs } = setup();

      session.saveGraphView(filtered);
      session.ready();
      session.requestScan();

      expect(logs.join('\n')).not.toContain('SECRETISH');
    });
  });

  it('forgets the graph view when there is no folder to scan', () => {
    const { session, graphView } = setup(undefined, []);
    session.saveGraphView(saved);

    session.requestScan();

    expect(graphView.get()).toEqual({ view: 'graph', moved: [] });
  });

  it('sends the scan status and held results each time the Webview is ready', () => {
    const { session, posted } = setup();

    session.ready();
    session.ready();

    expect(posted.map((m) => m.type)).toEqual([
      'host/graphView',
      'host/scanStatus',
      'host/scanResults',
      'host/graphView',
      'host/scanStatus',
      'host/scanResults',
    ]);
    expect(posted.every((m) => validateWebviewMessage(m))).toBe(true);
  });

  it('starts a scan on request and posts its state without sending paths', () => {
    const { session, posted, scanned } = setup();

    session.requestScan();

    expect(scanned).toEqual([['/work/shop']]);
    expect(posted[0]).toMatchObject({ type: 'host/scanStatus', payload: { state: 'running' } });
    expect(posted[1]).toMatchObject({
      type: 'host/scanResults',
      payload: { reset: true, folderNames: ['shop'] },
    });
    expect(JSON.stringify(posted)).not.toContain('/work/shop');
  });

  it('forwards attribution records in valid messages', () => {
    const { session, posted, handlers } = setup();
    session.requestScan();
    const records = attributionRecords('0'.repeat(32));

    handlers[0]?.batch({
      findings: [],
      diagnostics: [],
      applications: [records.application],
      reviewProjects: [records.reviewProject],
      dependencies: [records.dependency],
      attributions: [records.attribution],
      unassigned: [records.unassigned],
    });

    expect(posted.at(-1)).toMatchObject({
      type: 'host/scanResults',
      payload: { reset: false, applications: [records.application] },
    });
    expect(validateWebviewMessage(posted.at(-1))).toBe(true);
  });

  it('resolves whenReady after webview/ready', async () => {
    const { session } = setup();
    let ready = false;
    void session.whenReady().then(() => (ready = true));
    await Promise.resolve();
    expect(ready).toBe(false);
    session.ready();
    await session.whenReady();
    expect(ready).toBe(true);
  });

  it('pings after ready and accepts only the pong with the same requestId and nonce', async () => {
    const { session, posted, logs } = setup();
    session.ready();
    const pending = session.ping();
    await Promise.resolve();
    const ping = posted.at(-1) as HostPing;
    expect(validateWebviewMessage(ping)).toBe(true);
    expect(ping).toMatchObject({
      type: 'host/ping',
      requestId: ID,
      payload: { nonce: 'nonce-nonce-nonce-nonce' },
    });

    session.pong({
      protocolVersion: '1.8',
      type: 'webview/pong',
      requestId: ID,
      payload: { nonce: 'wrong-wrong-wrong-wrong' },
    });
    expect(
      logs.some((l) => l.startsWith('webview.message_rejected') && l.includes('pong_mismatch')),
    ).toBe(true);
    session.pong({
      protocolVersion: '1.8',
      type: 'webview/pong',
      requestId: ID,
      payload: ping.payload,
    });

    expect((await pending).roundTripMs).toBeGreaterThanOrEqual(0);
  });

  it('answers a health request with a validated host/analyzerHealth carrying its requestId', async () => {
    const { session, posted } = setup();
    await session.checkAnalyzerHealth({
      protocolVersion: '1.8',
      type: 'webview/requestAnalyzerHealth',
      requestId: ID,
      payload: {},
    });
    const message = session.lastAnalyzerHealth();
    expect(message).toEqual({
      protocolVersion: '1.8',
      type: 'host/analyzerHealth',
      requestId: ID,
      payload: { state: 'ok', health },
    });
    expect(validateWebviewMessage(message)).toBe(true);
    expect(posted.at(-1)).toEqual(message);
  });

  it('reports a failed health check as a diagnostic, to the Webview and the user', async () => {
    const diagnostic = {
      code: 'analyzer.timeout',
      severity: 'error' as const,
      message: 'Timed out.',
      source: 'extension' as const,
    };
    const { session, onDiagnostic } = setup({ ok: false, diagnostic });
    await session.checkAnalyzerHealth({
      protocolVersion: '1.8',
      type: 'webview/requestAnalyzerHealth',
      payload: {},
    });
    expect(session.lastAnalyzerHealth()?.payload).toEqual({ state: 'error', diagnostic });
    expect(onDiagnostic).toHaveBeenCalledWith(diagnostic);
  });

  it('starts a new ready cycle when the panel is re-attached', async () => {
    const { session } = setup();
    session.ready();
    await session.whenReady();
    session.detach();
    session.attach(() => undefined);
    let ready = false;
    void session.whenReady().then(() => (ready = true));
    await Promise.resolve();
    expect(ready).toBe(false);
  });

  it('passes a request to open source on to the opener', () => {
    const { session, openSource } = setup();
    const payload = { workspaceFolder: 0, findingId: 'a'.repeat(32), target: 'use' as const };

    session.openSource({ protocolVersion: '1.8', type: 'webview/openSource', payload });

    expect(openSource).toHaveBeenCalledWith(payload);
  });
});
