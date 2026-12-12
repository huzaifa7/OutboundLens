import {
  PROTOCOL_VERSION,
  protocolMajor,
  validateWebviewMessage,
  type WebviewCancelScan,
  type WebviewOpenSource,
  type WebviewPong,
  type WebviewReady,
  type WebviewRequestAnalyzerHealth,
  type WebviewRequestScan,
  type WebviewSaveGraphView,
} from '@outboundlens/contracts';
import type { Logger } from '../logging/logger.ts';

/** The Webview → Host allow-list (contracts/webview-messages.md). */
export const WEBVIEW_TO_HOST_TYPES = [
  'webview/ready',
  'webview/pong',
  'webview/requestAnalyzerHealth',
  'webview/requestScan',
  'webview/cancelScan',
  'webview/openSource',
  'webview/saveGraphView',
] as const;

export type WebviewToHostMessage =
  | WebviewReady
  | WebviewPong
  | WebviewRequestAnalyzerHealth
  | WebviewRequestScan
  | WebviewCancelScan
  | WebviewOpenSource
  | WebviewSaveGraphView;

export interface WebviewMessageHandlers {
  ready(message: WebviewReady): void;
  pong(message: WebviewPong): void;
  requestAnalyzerHealth(message: WebviewRequestAnalyzerHealth): void;
  requestScan(message: WebviewRequestScan): void;
  cancelScan(message: WebviewCancelScan): void;
  openSource(message: WebviewOpenSource): void;
  saveGraphView(message: WebviewSaveGraphView): void;
}

/**
 * The most serialised text one message from the Webview may hold (contracts/message-limits.md). The
 * largest valid message, a saved view of 5,000 moved nodes, is a fraction of it.
 */
export const MAX_MESSAGE_CHARACTERS = 1024 * 1024;

export type RejectionReason =
  'not_object' | 'type_not_allowed' | 'schema' | 'protocol_version' | 'too_large';

/** The length of the message written out, or undefined when it cannot be written out at all. */
function serialisedLength(value: unknown): number | undefined {
  try {
    return JSON.stringify(value).length;
  } catch {
    return undefined;
  }
}

export type RouteOutcome =
  | { accepted: true; type: WebviewToHostMessage['type'] }
  | { accepted: false; reason: RejectionReason };

/**
 * Validates every message from the Webview before acting on it (FR-022). A rejected message is logged
 * as `webview.message_rejected` with its type and a reason only; it is never echoed back.
 */
export class MessageRouter {
  private readonly handlers: WebviewMessageHandlers;
  private readonly logger: Logger;

  constructor(handlers: WebviewMessageHandlers, logger: Logger) {
    this.handlers = handlers;
    this.logger = logger;
  }

  route(raw: unknown): RouteOutcome {
    if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) {
      return this.reject(undefined, 'not_object');
    }
    const type = (raw as { type?: unknown }).type;
    if (!(WEBVIEW_TO_HOST_TYPES as readonly unknown[]).includes(type)) {
      return this.reject(type, 'type_not_allowed');
    }
    // The size comes before the shape, so an oversized message costs one length check, not a schema walk.
    const length = serialisedLength(raw);
    if (length === undefined) return this.reject(type, 'schema');
    if (length > MAX_MESSAGE_CHARACTERS) return this.reject(type, 'too_large');
    if (!validateWebviewMessage(raw)) return this.reject(type, 'schema');
    if (protocolMajor(raw.protocolVersion) !== protocolMajor(PROTOCOL_VERSION)) {
      return this.reject(type, 'protocol_version');
    }

    const message = raw as WebviewToHostMessage;
    this.logger.debug('webview.message_received', {
      type: message.type,
      ...('requestId' in message && message.requestId ? { requestId: message.requestId } : {}),
    });
    switch (message.type) {
      case 'webview/ready':
        this.handlers.ready(message);
        break;
      case 'webview/pong':
        this.handlers.pong(message);
        break;
      case 'webview/requestAnalyzerHealth':
        this.handlers.requestAnalyzerHealth(message);
        break;
      case 'webview/requestScan':
        this.handlers.requestScan(message);
        break;
      case 'webview/cancelScan':
        this.handlers.cancelScan(message);
        break;
      case 'webview/openSource':
        this.handlers.openSource(message);
        break;
      case 'webview/saveGraphView':
        this.handlers.saveGraphView(message);
        break;
    }
    return { accepted: true, type: message.type };
  }

  private reject(type: unknown, reason: RejectionReason): RouteOutcome {
    this.logger.rejected('webview.message_rejected', type, reason);
    return { accepted: false, reason };
  }
}
