import { useEffect, useState } from 'react';
import { PROTOCOL_VERSION } from '@outboundlens/contracts';
import type { Bridge } from './bridge.ts';

type Status =
  | { kind: 'idle' }
  | { kind: 'checking'; requestId: string }
  | { kind: 'ok'; analyzerVersion: string }
  | { kind: 'error'; message: string };

function statusText(status: Status): string {
  switch (status.kind) {
    case 'idle':
      return 'Analyzer not checked yet.';
    case 'checking':
      return 'Checking analyzer…';
    case 'ok':
      return `Analyzer connected (placeholder) v${status.analyzerVersion}`;
    case 'error':
      return status.message;
  }
}

/**
 * The F0 walking-skeleton UI. All text is rendered as React text nodes (no raw HTML), styling uses
 * VS Code theme variables only, and status changes are announced politely.
 */
export function App({ bridge }: { bridge: Bridge }) {
  const [status, setStatus] = useState<Status>({ kind: 'idle' });

  useEffect(() => {
    const unsubscribe = bridge.subscribe((message) => {
      if (message.type === 'host/ping') {
        bridge.send({
          protocolVersion: PROTOCOL_VERSION,
          type: 'webview/pong',
          requestId: message.requestId,
          payload: { nonce: message.payload.nonce },
        });
        return;
      }
      const { payload } = message;
      setStatus(
        payload.state === 'ok'
          ? { kind: 'ok', analyzerVersion: payload.health.analyzerVersion }
          : { kind: 'error', message: payload.diagnostic.message },
      );
    });
    bridge.send({ protocolVersion: PROTOCOL_VERSION, type: 'webview/ready', payload: {} });
    return unsubscribe;
  }, [bridge]);

  const checking = status.kind === 'checking';

  const checkAnalyzer = (): void => {
    if (checking) return;
    const requestId = crypto.randomUUID();
    setStatus({ kind: 'checking', requestId });
    bridge.send({
      protocolVersion: PROTOCOL_VERSION,
      type: 'webview/requestAnalyzerHealth',
      requestId,
      payload: {},
    });
  };

  return (
    <main className="app">
      <h1>OutboundLens</h1>
      <p className="subtitle">Walking skeleton: no dependency analysis yet.</p>
      {/* aria-disabled, not disabled: a disabled button would drop keyboard focus out of the panel. */}
      <button type="button" onClick={checkAnalyzer} aria-disabled={checking}>
        Check analyzer
      </button>
      <div role="status" aria-live="polite" className={`status status-${status.kind}`}>
        {statusText(status)}
      </div>
    </main>
  );
}
