import { randomUUID } from 'node:crypto';
import * as vscode from 'vscode';
import type { HostAnalyzerHealth } from '@outboundlens/contracts';
import type { OutboundLensTestApi } from '../../src/extension/src/test-api.ts';

export const EXTENSION_ID = 'outboundlens.outboundlens';
export const CANARY = 'OUTBOUNDLENS_CANARY_SECRET_9f3c';

/** Opens OutboundLens (activating it) and returns its test API. */
export async function openOutboundLens(): Promise<OutboundLensTestApi> {
  const extension = vscode.extensions.getExtension<OutboundLensTestApi>(EXTENSION_ID);
  if (!extension) throw new Error(`${EXTENSION_ID} is not installed in the test host`);
  await vscode.commands.executeCommand('outboundLens.open');
  return extension.activate();
}

export async function waitFor<T>(
  probe: () => T | undefined,
  timeoutMs: number,
  what: string,
): Promise<T> {
  const deadline = Date.now() + timeoutMs;
  for (;;) {
    const value = probe();
    if (value !== undefined) return value;
    if (Date.now() > deadline)
      throw new Error(`Timed out after ${String(timeoutMs)} ms waiting for ${what}`);
    await new Promise((resolve) => setTimeout(resolve, 20));
  }
}

/** Requests analyzer health as the Webview would, and waits for the host's answer to that request. */
export async function requestAnalyzerHealth(
  api: OutboundLensTestApi,
  timeoutMs = 20_000,
): Promise<{ message: HostAnalyzerHealth; elapsedMs: number }> {
  const requestId = randomUUID();
  const started = performance.now();
  const outcome = api.injectRawWebviewMessage({
    protocolVersion: '1.0',
    type: 'webview/requestAnalyzerHealth',
    requestId,
    payload: {},
  });
  if (!outcome.accepted) throw new Error(`health request rejected: ${outcome.reason}`);
  const message = await waitFor(
    () => {
      const last = api.lastAnalyzerHealth();
      return last?.requestId === requestId ? last : undefined;
    },
    timeoutMs,
    'host/analyzerHealth',
  );
  return { message, elapsedMs: performance.now() - started };
}
