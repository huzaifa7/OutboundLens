import * as vscode from 'vscode';
import type { OutboundLensTestApi } from '../../src/extension/src/test-api.ts';
import { waitFor } from '../editor-support/harness.ts';

/** True while a process with this id exists. Signal 0 only checks; it sends nothing. */
export function processExists(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    return (error as NodeJS.ErrnoException).code === 'EPERM';
  }
}

/** Waits until the process is gone, and returns how long that took. */
export async function waitUntilGone(pid: number, limitMs: number): Promise<number> {
  const started = performance.now();
  await waitFor(
    () => (processExists(pid) ? undefined : true),
    limitMs,
    `process ${String(pid)} to end`,
  );
  return performance.now() - started;
}

/** Starts a scan with the command, and waits until its analyzer is running. Returns its process id. */
export async function startScan(api: OutboundLensTestApi): Promise<number> {
  const before = api.analyzerProcessId();
  await vscode.commands.executeCommand('outboundLens.scan');
  return waitFor(
    () => {
      const pid = api.analyzerProcessId();
      return api.scanStatus().state === 'running' && pid !== undefined && pid !== before
        ? pid
        : undefined;
    },
    20_000,
    'the analyzer to start',
  );
}

export const cancelScan = (api: OutboundLensTestApi): void => {
  const outcome = api.injectRawWebviewMessage({
    protocolVersion: '1.8',
    type: 'webview/cancelScan',
    payload: {},
  });
  if (!outcome.accepted) throw new Error(`cancel rejected: ${outcome.reason}`);
};

/** Waits for the scan to end (any way), up to a limit. */
export async function scanEnded(api: OutboundLensTestApi, limitMs = 120_000): Promise<void> {
  await waitFor(
    () => (api.scanStatus().state === 'running' ? undefined : true),
    limitMs,
    'the scan to end',
  );
}
