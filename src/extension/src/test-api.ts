import type {
  GraphViewPayload,
  HostAnalyzerHealth,
  ScanResultsPayload,
  ScanStatusPayload,
} from '@outboundlens/contracts';
import type { RouteOutcome } from './panel/message-router.ts';

/**
 * Returned by `activate()` for the extension-integration and extension-e2e harnesses only
 * (contracts/webview-messages.md §Test hooks). It exposes message outcomes and the masked scan
 * results the Webview is sent, never raw repository data.
 */
export interface OutboundLensTestApi {
  /** Resolves after the Webview has sent `webview/ready`. */
  whenPanelReady(): Promise<void>;
  /** Sends `host/ping` and resolves when the matching `webview/pong` has been validated. */
  pingWebview(): Promise<{ roundTripMs: number }>;
  /** The most recent `host/analyzerHealth` message the host produced. */
  lastAnalyzerHealth(): HostAnalyzerHealth | undefined;
  /** Resolves when no scan is running. */
  whenScanFinished(): Promise<void>;
  /** The current scan state, as sent in `host/scanStatus`. */
  scanStatus(): ScanStatusPayload;
  /** The held results, as sent in `host/scanResults`. */
  scanResults(): ScanResultsPayload;
  /** The remembered graph view, as the Webview last saved it. */
  graphView(): GraphViewPayload;
  /** Routes a raw value exactly as if the Webview had posted it. */
  injectRawWebviewMessage(raw: unknown): RouteOutcome;
  /** Every line written to the OutboundLens log channel in this session (test runs only). */
  logOutput(): readonly string[];
  /** The id of the most recent analyzer process, to check that none is left (test runs only). */
  analyzerProcessId(): number | undefined;
  /** What the extension does when it is turned off or the window closes (test runs only). */
  shutdown(): void;
  /**
   * Milliseconds from the bundle's first statement until `activate()` returned (SC-011): module
   * evaluation plus activation, without the editor's own scheduling. Undefined outside the bundle.
   */
  activationMs(): number | undefined;
}
