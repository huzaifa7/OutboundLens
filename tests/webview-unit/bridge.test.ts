import { afterEach, describe, expect, it, vi } from 'vitest';
import { validateWebviewMessage } from '@outboundlens/contracts';
import { createBridge } from '../../src/webview/src/bridge.ts';
import { FakeVsCode } from './fake-vscode.ts';

const ID = '6f1c2b4e-8a1d-4a53-9a0e-2d6f0e7b9c11';
const ping = {
  protocolVersion: '1.0',
  type: 'host/ping',
  requestId: ID,
  payload: { nonce: 'abcdefghijklmnop' },
};

describe('Webview bridge', () => {
  const disposers: (() => void)[] = [];
  afterEach(() => {
    disposers.splice(0).forEach((d) => {
      d();
    });
    vi.restoreAllMocks();
  });

  it('delivers valid Host → Webview messages to subscribers', () => {
    const vscode = new FakeVsCode();
    const bridge = createBridge(vscode);
    const listener = vi.fn();
    disposers.push(bridge.subscribe(listener));

    vscode.deliver(ping);

    expect(listener).toHaveBeenCalledWith(ping);
  });

  it.each<[string, unknown]>([
    ['a non-object', 'host/ping'],
    ['an unknown type', { ...ping, type: 'host/exec' }],
    ['a Webview → Host type', { protocolVersion: '1.0', type: 'webview/ready', payload: {} }],
    ['an invalid payload', { ...ping, payload: { nonce: 'short' } }],
    ['an extra property', { ...ping, html: '<img src=x onerror=alert(1)>' }],
    ['another major version', { ...ping, protocolVersion: '2.0' }],
  ])('drops %s', (_name, data) => {
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const vscode = new FakeVsCode();
    const bridge = createBridge(vscode);
    const listener = vi.fn();
    disposers.push(bridge.subscribe(listener));

    vscode.deliver(data);

    expect(listener).not.toHaveBeenCalled();
    expect(vscode.posted).toEqual([]);
  });

  it('sends only messages that pass the contract', () => {
    const vscode = new FakeVsCode();
    const bridge = createBridge(vscode);

    bridge.send({ protocolVersion: '1.0', type: 'webview/ready', payload: {} });

    expect(vscode.posted).toHaveLength(1);
    expect(validateWebviewMessage(vscode.posted[0])).toBe(true);
  });

  it('stops delivering after unsubscribe', () => {
    const vscode = new FakeVsCode();
    const bridge = createBridge(vscode);
    const listener = vi.fn();
    bridge.subscribe(listener)();

    vscode.deliver(ping);

    expect(listener).not.toHaveBeenCalled();
  });
});
