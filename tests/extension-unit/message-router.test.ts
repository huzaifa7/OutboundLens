import { describe, expect, it, vi } from 'vitest';
import {
  MessageRouter,
  WEBVIEW_TO_HOST_TYPES,
} from '../../src/extension/src/panel/message-router.ts';
import { Logger } from '../../src/extension/src/logging/logger.ts';
import { createRedactor } from '../../src/extension/src/logging/redactor.ts';

const CANARY = 'OUTBOUNDLENS_CANARY_SECRET_9f3c';
const ID = '6f1c2b4e-8a1d-4a53-9a0e-2d6f0e7b9c11';

function setup() {
  const logs: string[] = [];
  const push = (line: string): void => {
    logs.push(line);
  };
  const handlers = {
    ready: vi.fn(),
    pong: vi.fn(),
    requestAnalyzerHealth: vi.fn(),
    requestScan: vi.fn(),
    cancelScan: vi.fn(),
    openSource: vi.fn(),
    saveGraphView: vi.fn(),
  };
  const router = new MessageRouter(
    handlers,
    new Logger({ trace: push, debug: push, info: push, warn: push, error: push }, createRedactor()),
  );
  return { router, handlers, logs };
}

const ready = { protocolVersion: '1.0', type: 'webview/ready', payload: {} };
const pong = {
  protocolVersion: '1.0',
  type: 'webview/pong',
  requestId: ID,
  payload: { nonce: 'abcdefghijklmnop' },
};
const requestHealth = {
  protocolVersion: '1.0',
  type: 'webview/requestAnalyzerHealth',
  payload: {},
};

describe('MessageRouter (Webview → Host)', () => {
  it('allows exactly the Webview → Host types', () => {
    expect([...WEBVIEW_TO_HOST_TYPES].sort()).toEqual(
      [
        'webview/cancelScan',
        'webview/openSource',
        'webview/pong',
        'webview/ready',
        'webview/requestAnalyzerHealth',
        'webview/requestScan',
        'webview/saveGraphView',
      ].sort(),
    );
  });

  it('routes each allowed message to its handler', () => {
    const { router, handlers } = setup();
    expect(router.route(ready)).toEqual({ accepted: true, type: 'webview/ready' });
    expect(router.route(pong)).toEqual({ accepted: true, type: 'webview/pong' });
    expect(router.route(requestHealth)).toEqual({
      accepted: true,
      type: 'webview/requestAnalyzerHealth',
    });
    expect(handlers.ready).toHaveBeenCalledTimes(1);
    expect(handlers.pong).toHaveBeenCalledWith(pong);
    expect(handlers.requestAnalyzerHealth).toHaveBeenCalledWith(requestHealth);
  });

  const saveGraphView = {
    protocolVersion: '1.8',
    type: 'webview/saveGraphView',
    payload: { view: 'graph', selectedId: 'a'.repeat(32), moved: [] },
  };

  it('routes a saved graph view to its handler without logging what it holds', () => {
    const { router, handlers, logs } = setup();

    expect(router.route(saveGraphView).accepted).toBe(true);

    expect(handlers.saveGraphView).toHaveBeenCalledWith(saveGraphView);
    expect(logs.join('\n')).not.toContain('a'.repeat(32));
  });

  it.each([
    [{ view: 'table', moved: [] }],
    [{ view: 'graph' }],
    [{ view: 'graph', moved: [], selectedId: 'OUTBOUNDLENS_CANARY' }],
    [{ view: 'graph', moved: [], path: 'C:/secret' }],
  ])('rejects a graph view that is not as agreed', (payload) => {
    const { router, handlers, logs } = setup();

    expect(router.route({ ...saveGraphView, payload })).toEqual({
      accepted: false,
      reason: 'schema',
    });
    expect(handlers.saveGraphView).not.toHaveBeenCalled();
    expect(logs.join('\n')).not.toContain('OUTBOUNDLENS_CANARY');
  });

  it('routes the scan messages to their handlers', () => {
    const { router, handlers } = setup();
    const requestScan = { protocolVersion: '1.8', type: 'webview/requestScan', payload: {} };
    const cancelScan = { protocolVersion: '1.8', type: 'webview/cancelScan', payload: {} };

    expect(router.route(requestScan)).toEqual({ accepted: true, type: 'webview/requestScan' });
    expect(router.route(cancelScan)).toEqual({ accepted: true, type: 'webview/cancelScan' });

    expect(handlers.requestScan).toHaveBeenCalledWith(requestScan);
    expect(handlers.cancelScan).toHaveBeenCalledWith(cancelScan);
  });

  it('rejects a scan request that tries to choose what to scan', () => {
    const { router, handlers } = setup();

    expect(
      router.route({
        protocolVersion: '1.8',
        type: 'webview/requestScan',
        payload: { workspaceFolders: [{ path: CANARY }] },
      }),
    ).toEqual({ accepted: false, reason: 'schema' });

    expect(handlers.requestScan).not.toHaveBeenCalled();
  });

  const openSource = {
    protocolVersion: '1.8',
    type: 'webview/openSource',
    payload: { workspaceFolder: 0, findingId: 'a'.repeat(32), target: 'use' },
  };

  it('routes a request to open source to its handler', () => {
    const { router, handlers } = setup();

    expect(router.route(openSource)).toEqual({ accepted: true, type: 'webview/openSource' });

    expect(handlers.openSource).toHaveBeenCalledWith(openSource);
  });

  it.each<[string, object]>([
    ['a path', { path: CANARY }],
    ['a line', { line: 3 }],
    ['an id that is not one', { findingId: CANARY }],
    ['an unknown target', { target: CANARY }],
  ])('rejects a request to open source that carries %s', (_name, extra) => {
    const { router, handlers, logs } = setup();

    expect(router.route({ ...openSource, payload: { ...openSource.payload, ...extra } })).toEqual({
      accepted: false,
      reason: 'schema',
    });

    expect(handlers.openSource).not.toHaveBeenCalled();
    expect(logs.join('\n')).not.toContain(CANARY);
  });

  it.each<[string, unknown, string]>([
    ['a non-object', CANARY, 'not_object'],
    ['null', null, 'not_object'],
    ['an array', [ready], 'not_object'],
    [
      'an unknown type',
      { ...ready, type: 'webview/exec', payload: { cmd: CANARY } },
      'type_not_allowed',
    ],
    [
      'a Host → Webview type',
      {
        protocolVersion: '1.0',
        type: 'host/ping',
        requestId: ID,
        payload: { nonce: 'abcdefghijklmnop' },
      },
      'type_not_allowed',
    ],
    ['a missing type', { protocolVersion: '1.0', payload: { secret: CANARY } }, 'type_not_allowed'],
    ['an extra property', { ...ready, secret: CANARY }, 'schema'],
    ['a non-empty payload', { ...ready, payload: { password: CANARY } }, 'schema'],
    ['a bad nonce', { ...pong, payload: { nonce: CANARY.replace(/_/g, ' ') } }, 'schema'],
    ['another major version', { ...ready, protocolVersion: '2.0' }, 'protocol_version'],
  ])(
    'rejects %s with webview.message_rejected, logging type and reason only',
    (_name, raw, reason) => {
      const { router, handlers, logs } = setup();

      expect(router.route(raw)).toEqual({ accepted: false, reason });

      expect(handlers.ready).not.toHaveBeenCalled();
      expect(handlers.pong).not.toHaveBeenCalled();
      expect(handlers.requestAnalyzerHealth).not.toHaveBeenCalled();
      expect(logs).toHaveLength(1);
      expect(logs[0]).toMatch(/^webview\.message_rejected \{"type":"[^"]*","reason":"[a-z_]+"\}$/);
      expect(logs[0]).toContain(`"reason":"${reason}"`);
      expect(logs[0]).not.toContain(CANARY);
    },
  );

  it('logs accepted messages as metadata only', () => {
    const { router, logs } = setup();
    router.route(pong);
    expect(logs.join('\n')).not.toContain('abcdefghijklmnop');
  });
  describe('the size ceiling (contracts/message-limits.md)', () => {
    const CEILING = 1024 * 1024;
    const padded = (size: number) => ({ ...ready, extra: 'x'.repeat(size) });

    it('refuses a message over 1 MiB as too_large, before its shape is looked at', () => {
      const { router, handlers, logs } = setup();
      // The message would also fail the schema; the reason shows the size was judged first.
      const outcome = router.route(padded(CEILING + 1));

      expect(outcome).toEqual({ accepted: false, reason: 'too_large' });
      expect(handlers.ready).not.toHaveBeenCalled();
      expect(logs).toHaveLength(1);
      expect(logs[0]).toMatch(
        /^webview\.message_rejected \{"type":"webview\/ready","reason":"too_large"\}$/,
      );
    });

    it('logs the type and the reason and nothing from the payload', () => {
      const { router, logs } = setup();

      router.route({ ...padded(CEILING), payload: { secret: CANARY } });

      expect(logs.join('\n')).not.toContain(CANARY);
      expect(logs.join('\n')).not.toContain('xxxxxxxx');
    });

    it('still judges a message just under the ceiling by its shape', () => {
      const { router, handlers } = setup();

      expect(router.route(padded(CEILING - 1024))).toEqual({ accepted: false, reason: 'schema' });
      expect(handlers.ready).not.toHaveBeenCalled();
    });

    it('refuses a message that cannot be written out, without throwing', () => {
      const { router, handlers } = setup();
      const cycle: Record<string, unknown> = { ...ready };
      cycle['self'] = cycle;

      expect(router.route(cycle)).toEqual({ accepted: false, reason: 'schema' });
      expect(handlers.ready).not.toHaveBeenCalled();
    });

    it('still accepts the largest message the panel can send: a saved view of 5,000 moved nodes', () => {
      const { router, handlers } = setup();
      const moved = Array.from({ length: 5000 }, (_, index) => ({
        id: index.toString(16).padStart(32, '0'),
        x: -99999.5,
        y: 99999.5,
      }));

      const outcome = router.route({ ...saveGraphView, payload: { view: 'graph', moved } });

      expect(outcome.accepted).toBe(true);
      expect(handlers.saveGraphView).toHaveBeenCalledTimes(1);
    });
  });
});
