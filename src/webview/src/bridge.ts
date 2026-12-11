import {
  PROTOCOL_VERSION,
  protocolMajor,
  validateWebviewMessage,
  type HostAnalyzerHealth,
  type HostGraphView,
  type HostPing,
  type HostScanResults,
  type HostScanStatus,
  type WebviewCancelScan,
  type WebviewOpenSource,
  type WebviewPong,
  type WebviewReady,
  type WebviewRequestAnalyzerHealth,
  type WebviewRequestScan,
  type WebviewSaveGraphView,
} from '@outboundlens/contracts';

/** What `acquireVsCodeApi()` provides that the Webview uses. */
export interface VsCodeApi {
  postMessage(message: unknown): void;
}

export type HostToWebviewMessage =
  HostPing | HostAnalyzerHealth | HostScanStatus | HostScanResults | HostGraphView;
export type WebviewToHostMessage =
  | WebviewReady
  | WebviewPong
  | WebviewRequestAnalyzerHealth
  | WebviewRequestScan
  | WebviewCancelScan
  | WebviewOpenSource
  | WebviewSaveGraphView;

/** The Host → Webview allow-list (contracts/webview-messages.md). */
export const HOST_TO_WEBVIEW_TYPES = [
  'host/ping',
  'host/analyzerHealth',
  'host/scanStatus',
  'host/scanResults',
  'host/graphView',
] as const;

export interface Bridge {
  send(message: WebviewToHostMessage): void;
  /** Receives only messages that pass validation; returns an unsubscribe function. */
  subscribe(listener: (message: HostToWebviewMessage) => void): () => void;
}

function rejectionReason(data: unknown): string | undefined {
  if (typeof data !== 'object' || data === null || Array.isArray(data)) return 'not_object';
  const type = (data as { type?: unknown }).type;
  if (!(HOST_TO_WEBVIEW_TYPES as readonly unknown[]).includes(type)) return 'type_not_allowed';
  if (!validateWebviewMessage(data)) return 'schema';
  if (protocolMajor(data.protocolVersion) !== protocolMajor(PROTOCOL_VERSION))
    return 'protocol_version';
  return undefined;
}

/**
 * Validates every message in both directions (FR-022). Rejected host messages are dropped; only a
 * reason code is reported, never their content.
 */
export function createBridge(api: VsCodeApi, target: Window = window): Bridge {
  return {
    send(message) {
      if (validateWebviewMessage(message)) api.postMessage(message);
    },
    subscribe(listener) {
      const onMessage = (event: MessageEvent): void => {
        const data: unknown = event.data;
        const reason = rejectionReason(data);
        if (reason) {
          console.warn('host.message_rejected', reason);
          return;
        }
        listener(data as HostToWebviewMessage);
      };
      target.addEventListener('message', onMessage);
      return () => {
        target.removeEventListener('message', onMessage);
      };
    },
  };
}
