import { useEffect, useRef, useState } from 'react';
import { PROTOCOL_VERSION, type OpenSourcePayload } from '@outboundlens/contracts';
import type { Bridge } from './bridge.ts';
import { ResultsList } from './results/ResultsList.tsx';
import { announcement, NOT_SCANNED, progressText, withResults } from './results/scan-state.ts';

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
 * The OutboundLens panel: an analyzer check and a workspace scan with its results. All text is
 * rendered as React text nodes (no raw HTML), styling uses VS Code theme variables only, and status
 * changes are announced politely.
 */
export function App({ bridge }: { bridge: Bridge }) {
  const [status, setStatus] = useState<Status>({ kind: 'idle' });
  const [scan, setScan] = useState(NOT_SCANNED);
  const scanButton = useRef<HTMLButtonElement>(null);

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
      if (message.type === 'host/scanStatus') {
        const { payload } = message;
        setScan((view) => ({ ...view, status: payload }));
        return;
      }
      if (message.type === 'host/scanResults') {
        const { payload } = message;
        setScan((view) => withResults(view, payload));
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

  const scanning = scan.status.state === 'running';
  const startScan = (): void => {
    if (scanning) return;
    bridge.send({ protocolVersion: PROTOCOL_VERSION, type: 'webview/requestScan', payload: {} });
  };
  const cancelScan = (): void => {
    bridge.send({ protocolVersion: PROTOCOL_VERSION, type: 'webview/cancelScan', payload: {} });
    // The Cancel button disappears when the scan ends, which would drop focus out of the panel.
    scanButton.current?.focus();
  };
  const openSource = (payload: OpenSourcePayload): void => {
    bridge.send({ protocolVersion: PROTOCOL_VERSION, type: 'webview/openSource', payload });
  };
  const progress = progressText(scan);

  return (
    <main className="app">
      <h1>OutboundLens</h1>
      <p className="subtitle">
        Finds the external dependencies in your configuration and source code. Nothing leaves this
        machine.
      </p>
      {/* aria-disabled, not disabled: a disabled button would drop keyboard focus out of the panel. */}
      <button type="button" onClick={checkAnalyzer} aria-disabled={checking}>
        Check analyzer
      </button>
      <div role="status" aria-live="polite" className={`status status-${status.kind}`}>
        {statusText(status)}
      </div>
      <div className="scan-actions">
        <button ref={scanButton} type="button" onClick={startScan} aria-disabled={scanning}>
          Scan workspace
        </button>
        {scanning && (
          <button type="button" onClick={cancelScan}>
            Cancel
          </button>
        )}
      </div>
      <p aria-live="polite" aria-atomic="true" data-testid="scan-announcement" className="status">
        {announcement(scan)}
      </p>
      {progress !== undefined && <p className="subtitle">{progress}</p>}
      <ResultsList
        finished={scan.status.state === 'complete' || scan.status.state === 'partial'}
        results={scan}
        reviewProjects={scan.reviewProjects}
        diagnostics={scan.diagnostics}
        folderNames={scan.folderNames}
        onOpenSource={openSource}
      />
    </main>
  );
}
