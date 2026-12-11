import { randomUUID } from 'node:crypto';
import {
  PROTOCOL_VERSION,
  validateWebviewMessage,
  type Diagnostic,
  type HostAnalyzerHealth,
  type HostGraphView,
  type HostPing,
  type HostScanResults,
  type HostScanStatus,
  type OpenSourcePayload,
  type WebviewMessage,
  type WebviewOpenSource,
  type WebviewPong,
  type WebviewRequestAnalyzerHealth,
  type WebviewSaveGraphView,
} from '@outboundlens/contracts';
import type { HealthOutcome } from '../analyzer/analyzer-client.ts';
import type { Logger } from '../logging/logger.ts';
import type { ScanController } from '../scan/scan-controller.ts';
import { createNonce } from './csp.ts';
import type { GraphViewStore } from './graph-view-store.ts';
import type { WebviewMessageHandlers } from './message-router.ts';

export const PING_TIMEOUT_MS = 10_000;

export interface HostSessionDeps {
  analyzer: { health(): Promise<HealthOutcome> };
  scan: Pick<ScanController, 'start' | 'cancel' | 'status' | 'results' | 'subscribe'>;
  sourceOpener: { open(payload: OpenSourcePayload): Promise<void> };
  graphView: GraphViewStore;
  logger: Logger;
  /** Shows an analyzer failure to the user (FR-026). */
  onDiagnostic?: (diagnostic: Diagnostic) => void;
  newId?: () => string;
  newNonce?: () => string;
}

interface Deferred {
  promise: Promise<void>;
  resolve: () => void;
}

function deferred(): Deferred {
  let resolve!: () => void;
  const promise = new Promise<void>((r) => {
    resolve = r;
  });
  return { promise, resolve };
}

/**
 * The host side of the Webview conversation (contracts/webview-messages.md): readiness, the validated
 * ping round-trip (FR-028), analyzer health requests, scans and the graph view that is remembered.
 * Every outgoing message is validated first.
 */
export class HostSession implements WebviewMessageHandlers {
  private readonly deps: HostSessionDeps;
  private post: ((message: WebviewMessage) => unknown) | undefined;
  private readiness = deferred();
  private readonly pendingPings = new Map<
    string,
    { nonce: string; started: number; resolve: (ms: number) => void }
  >();
  private lastHealth: HostAnalyzerHealth | undefined;

  constructor(deps: HostSessionDeps) {
    this.deps = deps;
    deps.scan.subscribe({
      status: (payload) => {
        // With no folder open there is nothing the remembered view could be about.
        if (payload.state === 'no_workspace') deps.graphView.clear();
        this.sendScanStatus(payload);
      },
      results: (payload) => {
        this.sendScanResults(payload);
      },
    });
  }

  /** Connects a panel's `postMessage`; a new panel starts a new ready cycle. */
  attach(post: (message: WebviewMessage) => unknown): void {
    this.post = post;
    this.readiness = deferred();
  }

  detach(): void {
    this.post = undefined;
    this.readiness = deferred();
    this.pendingPings.clear();
  }

  whenReady(): Promise<void> {
    return this.readiness.promise;
  }

  lastAnalyzerHealth(): HostAnalyzerHealth | undefined {
    return this.lastHealth;
  }

  /**
   * The Webview keeps no state, so each time it loads it is sent the graph view, the scan status and
   * the results again. The view goes first, so the graph is first drawn as it was left.
   */
  ready(): void {
    this.readiness.resolve();
    const view: HostGraphView = {
      protocolVersion: PROTOCOL_VERSION,
      type: 'host/graphView',
      payload: this.deps.graphView.get(),
    };
    this.send(view);
    this.sendScanStatus(this.deps.scan.status());
    this.sendScanResults(this.deps.scan.results());
  }

  requestScan(): void {
    void this.deps.scan.start();
  }

  cancelScan(): void {
    this.deps.scan.cancel();
  }

  saveGraphView(message: WebviewSaveGraphView): void {
    this.deps.graphView.set(message.payload);
  }

  openSource(message: WebviewOpenSource): void {
    void this.deps.sourceOpener.open(message.payload);
  }

  async ping(): Promise<{ roundTripMs: number }> {
    await this.whenReady();
    const requestId = (this.deps.newId ?? randomUUID)();
    const nonce = (this.deps.newNonce ?? createNonce)();
    const message: HostPing = {
      protocolVersion: PROTOCOL_VERSION,
      type: 'host/ping',
      requestId,
      payload: { nonce },
    };
    const roundTripMs = await new Promise<number>((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pendingPings.delete(requestId);
        reject(new Error('webview/pong not received in time'));
      }, PING_TIMEOUT_MS);
      this.pendingPings.set(requestId, {
        nonce,
        started: performance.now(),
        resolve: (ms) => {
          clearTimeout(timer);
          resolve(ms);
        },
      });
      this.send(message);
    });
    this.deps.logger.info('webview.ping', {
      requestId,
      outcome: 'ok',
      durationMs: Math.round(roundTripMs),
    });
    return { roundTripMs };
  }

  pong(message: WebviewPong): void {
    const pending = this.pendingPings.get(message.requestId);
    if (pending?.nonce !== message.payload.nonce) {
      this.deps.logger.rejected('webview.message_rejected', message.type, 'pong_mismatch');
      return;
    }
    this.pendingPings.delete(message.requestId);
    pending.resolve(performance.now() - pending.started);
  }

  requestAnalyzerHealth(message: WebviewRequestAnalyzerHealth): void {
    void this.checkAnalyzerHealth(message);
  }

  /** Runs the analyzer health check and posts `host/analyzerHealth`; resolves once it is sent. */
  async checkAnalyzerHealth(message: WebviewRequestAnalyzerHealth): Promise<void> {
    const outcome = await this.deps.analyzer.health();
    const reply: HostAnalyzerHealth = {
      protocolVersion: PROTOCOL_VERSION,
      type: 'host/analyzerHealth',
      ...(message.requestId ? { requestId: message.requestId } : {}),
      payload: outcome.ok
        ? { state: 'ok', health: outcome.health }
        : { state: 'error', diagnostic: outcome.diagnostic },
    };
    if (!outcome.ok) this.deps.onDiagnostic?.(outcome.diagnostic);
    this.lastHealth = reply;
    this.send(reply);
  }

  private sendScanStatus(payload: HostScanStatus['payload']): void {
    this.send({ protocolVersion: PROTOCOL_VERSION, type: 'host/scanStatus', payload });
  }

  private sendScanResults(payload: HostScanResults['payload']): void {
    this.send({ protocolVersion: PROTOCOL_VERSION, type: 'host/scanResults', payload });
  }

  private send(message: WebviewMessage): void {
    if (!validateWebviewMessage(message)) {
      this.deps.logger.error('host.message_invalid', { type: (message as { type: string }).type });
      return;
    }
    this.post?.(message);
  }
}
