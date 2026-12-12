import { act, cleanup, render } from '@testing-library/react';
import { createElement } from 'react';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { validateWebviewMessage } from '@outboundlens/contracts';
import { MessageRouter } from '../../src/extension/src/panel/message-router.ts';
import { Logger } from '../../src/extension/src/logging/logger.ts';
import { createRedactor } from '../../src/extension/src/logging/redactor.ts';
import { App } from '../../src/webview/src/App.tsx';
import { createBridge } from '../../src/webview/src/bridge.ts';
import { FakeVsCode } from '../webview-unit/fake-vscode.ts';
import { RESULTS, WEB, node, showGraph } from '../webview-unit/graph-fixture.ts';
import { renderApp, summary } from '../webview-unit/view-fixtures.ts';
import { Collector } from './collect.ts';
import {
  PAYLOAD_MARKER,
  directionOf,
  invalidExamples,
  mutantsOf,
  validExamples,
} from './mutants.ts';
import { installFlowStubs } from './render-helpers.ts';

beforeAll(installFlowStubs);
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

function router() {
  const collector = new Collector();
  const handlers = {
    ready: vi.fn(),
    pong: vi.fn(),
    requestAnalyzerHealth: vi.fn(),
    requestScan: vi.fn(),
    cancelScan: vi.fn(),
    openSource: vi.fn(),
    saveGraphView: vi.fn(),
  };
  const logger = new Logger(collector.logSink(), createRedactor());
  return { router: new MessageRouter(handlers, logger), handlers, collector };
}

const called = (handlers: Record<string, ReturnType<typeof vi.fn>>): number =>
  Object.values(handlers).reduce((sum, handler) => sum + handler.mock.calls.length, 0);

const mutants = mutantsOf();
const toHost = mutants.filter((mutant) => mutant.direction === 'panel-to-host');
const toPanel = mutants.filter((mutant) => mutant.direction === 'host-to-panel');

describe('the mutants', () => {
  it('are made from every valid example, in both directions', () => {
    expect(validExamples().length).toBeGreaterThanOrEqual(25);
    expect(toHost.length).toBeGreaterThan(0);
    expect(toPanel.length).toBeGreaterThan(0);
    // Six changes for every example, and the seventh (too large) for panel-to-host only.
    expect(mutants.length).toBe(validExamples().length * 6 + toHost.length / 7);
  });
});

describe('panel to host: the router refuses every mutant (FR-004, FR-005)', () => {
  it.each(toHost.map((mutant) => [`${mutant.from} / ${mutant.change}`, mutant] as const))(
    '%s',
    (_name, mutant) => {
      const { router: subject, handlers, collector } = router();

      const outcome = subject.route(mutant.message);

      expect(outcome).toEqual({ accepted: false, reason: mutant.expected });
      expect(called(handlers)).toBe(0);
      expect(collector.count('log')).toBe(1);
      expect(collector.text()).not.toContain(PAYLOAD_MARKER);
      expect(collector.text()).toContain(mutant.expected);
    },
  );

  it('refuses every message meant for the other direction', () => {
    for (const { message } of validExamples().filter(
      ({ message: m }) => directionOf(m) === 'host-to-panel',
    )) {
      const { router: subject, handlers } = router();
      expect(subject.route(message)).toEqual({ accepted: false, reason: 'type_not_allowed' });
      expect(called(handlers)).toBe(0);
    }
  });

  it('refuses every invalid example', () => {
    for (const { name, message } of invalidExamples()) {
      const { router: subject, handlers } = router();
      const type = (message as { type?: string }).type ?? '';
      if (type.startsWith('host/')) continue;
      expect(subject.route(message).accepted, name).toBe(false);
      expect(called(handlers), name).toBe(0);
    }
  });

  it('still accepts every valid panel-to-host example', () => {
    for (const { name, message } of validExamples().filter(
      ({ message: m }) => directionOf(m) === 'panel-to-host',
    )) {
      const { router: subject } = router();
      expect(subject.route(message).accepted, name).toBe(true);
    }
  });
});

describe('host to panel: the panel refuses every mutant (FR-004, FR-006)', () => {
  it.each(toPanel.map((mutant) => [`${mutant.from} / ${mutant.change}`, mutant] as const))(
    '%s',
    (_name, mutant) => {
      const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
      const vscode = new FakeVsCode();
      const listener = vi.fn();
      const stop = createBridge(vscode).subscribe(listener);

      vscode.deliver(mutant.message);
      stop();

      expect(listener).not.toHaveBeenCalled();
      expect(vscode.posted).toEqual([]);
      expect(warn).toHaveBeenCalledTimes(1);
      expect(JSON.stringify(warn.mock.calls)).not.toContain(PAYLOAD_MARKER);
    },
  );

  it('refuses every message meant for the other direction', () => {
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    for (const { message } of validExamples().filter(
      ({ message: m }) => directionOf(m) === 'panel-to-host',
    )) {
      const vscode = new FakeVsCode();
      const listener = vi.fn();
      const stop = createBridge(vscode).subscribe(listener);
      vscode.deliver(message);
      stop();
      expect(listener).not.toHaveBeenCalled();
    }
  });

  it('refuses every invalid example', () => {
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    for (const { name, message } of invalidExamples()) {
      const vscode = new FakeVsCode();
      const listener = vi.fn();
      const stop = createBridge(vscode).subscribe(listener);
      vscode.deliver(message);
      stop();
      expect(listener, name).not.toHaveBeenCalled();
    }
  });

  it('does not send a message the contract refuses', () => {
    const vscode = new FakeVsCode();
    const bridge = createBridge(vscode);
    // A changed version is judged by the receiver, which compares the major part.
    for (const mutant of toHost.filter(({ change }) => change !== 'change-version')) {
      bridge.send(mutant.message as Parameters<typeof bridge.send>[0]);
    }
    expect(vscode.posted).toEqual([]);
    for (const { message } of validExamples().filter(
      ({ message: m }) => directionOf(m) === 'panel-to-host',
    )) {
      expect(validateWebviewMessage(message)).toBe(true);
    }
  });
});

describe('what the panel shows is kept when a message is refused (FR-006)', () => {
  it('keeps every node and the status after a flood of refused messages', () => {
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const app = showGraph();
    const before = document.body.innerHTML;

    for (const mutant of toPanel) {
      act(() => {
        app.vscode.deliver(mutant.message);
      });
    }

    expect(document.body.innerHTML).toBe(before);
    expect(node(WEB)).toBeTruthy();
  });
});

describe('stale, repeated and out-of-order messages leave nothing half applied (FR-004 to FR-006)', () => {
  it('shows no selection when the saved view points at a node that is not held', () => {
    const app = renderApp('graph');
    act(() => {
      app.vscode.deliver({
        protocolVersion: '1.8',
        type: 'host/graphView',
        payload: {
          view: 'graph',
          moved: [{ id: 'f'.repeat(32), x: 5, y: 5 }],
          selectedId: 'e'.repeat(32),
        },
      });
    });
    app.status({ state: 'complete', summary });
    app.results(RESULTS);

    expect(document.querySelector('[aria-label="Dependency inspector"]')).toBeNull();
    expect(node(WEB)).toBeTruthy();
  });

  it('copes with results that arrive before any status, and with a status after them', () => {
    const app = renderApp('graph');
    app.results(RESULTS);
    app.status({
      state: 'running',
      progress: { directoriesVisited: 1, filesAnalysed: 1, findingsSoFar: 1 },
    });
    app.status({ state: 'complete', summary });

    expect(node(WEB)).toBeTruthy();
  });

  it('copes with results that carry no reset after results that did', () => {
    const app = renderApp('graph');
    app.status({ state: 'complete', summary });
    app.results(RESULTS);
    app.results({ ...RESULTS, reset: false });

    expect(document.querySelectorAll('.react-flow__node').length).toBeGreaterThan(0);
  });

  it('answers a flood of the same valid message without changing what it shows', () => {
    const vscode = new FakeVsCode();
    render(createElement(App, { bridge: createBridge(vscode) }));
    const status = {
      protocolVersion: '1.8',
      type: 'host/scanStatus',
      payload: { state: 'complete', summary },
    };
    act(() => {
      vscode.deliver(status);
    });
    const once = document.body.innerHTML;

    act(() => {
      for (let count = 0; count < 500; count += 1) vscode.deliver(status);
    });

    expect(document.body.innerHTML).toBe(once);
  });

  it('calls the handler once per valid message in a flood, and never twice for one', () => {
    const { router: subject, handlers } = router();
    const request = validExamples().find(({ name }) => name.includes('webview-request-scan'));
    for (let count = 0; count < 500; count += 1) subject.route(request?.message);

    expect(handlers.requestScan).toHaveBeenCalledTimes(500);
    expect(called(handlers)).toBe(500);
  });
});
