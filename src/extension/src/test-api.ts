import type { HostAnalyzerHealth } from '@outboundlens/contracts';
import type { RouteOutcome } from './panel/message-router.ts';

/**
 * Returned by `activate()` for the extension-integration and extension-e2e harnesses only
 * (contracts/webview-messages.md §Test hooks). It exposes message outcomes, never repository data.
 */
export interface OutboundLensTestApi {
  /** Resolves after the Webview has sent `webview/ready`. */
  whenPanelReady(): Promise<void>;
  /** Sends `host/ping` and resolves when the matching `webview/pong` has been validated. */
  pingWebview(): Promise<{ roundTripMs: number }>;
  /** The most recent `host/analyzerHealth` message the host produced. */
  lastAnalyzerHealth(): HostAnalyzerHealth | undefined;
  /** Routes a raw value exactly as if the Webview had posted it. */
  injectRawWebviewMessage(raw: unknown): RouteOutcome;
  /** Every line written to the OutboundLens log channel in this session (test runs only). */
  logOutput(): readonly string[];
  /**
   * Milliseconds from the bundle's first statement until `activate()` returned (SC-011): module
   * evaluation plus activation, without the editor's own scheduling. Undefined outside the bundle.
   */
  activationMs(): number | undefined;
}
