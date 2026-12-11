import * as vscode from 'vscode';
import type { Logger } from '../logging/logger.ts';
import { createNonce, renderWebviewHtml } from './csp.ts';
import type { HostSession } from './host-session.ts';
import type { MessageRouter } from './message-router.ts';

/**
 * The OutboundLens Webview panel. Scripts are enabled, local resources are limited to the built
 * Webview assets (dist/webview), and every render gets a fresh CSP nonce (FR-024). Every message
 * from the Webview goes through the router; the session handles the conversation.
 */
export class OutboundLensPanel {
  private static current: OutboundLensPanel | undefined;

  private readonly panel: vscode.WebviewPanel;

  private constructor(panel: vscode.WebviewPanel) {
    this.panel = panel;
  }

  /** The editor column OutboundLens is in, if it is open and showing. */
  static column(): vscode.ViewColumn | undefined {
    return OutboundLensPanel.current?.panel.viewColumn;
  }

  static show(
    extensionUri: vscode.Uri,
    session: HostSession,
    router: MessageRouter,
    logger: Logger,
  ): void {
    if (OutboundLensPanel.current) {
      OutboundLensPanel.current.panel.reveal();
      return;
    }
    const assets = vscode.Uri.joinPath(extensionUri, 'dist', 'webview');
    const panel = vscode.window.createWebviewPanel(
      'outboundLens',
      'OutboundLens',
      vscode.ViewColumn.Active,
      {
        enableScripts: true,
        localResourceRoots: [assets],
        retainContextWhenHidden: false,
      },
    );
    const instance = new OutboundLensPanel(panel);
    OutboundLensPanel.current = instance;

    const webview = panel.webview;
    session.attach((message) => webview.postMessage(message));
    webview.onDidReceiveMessage((raw: unknown) => {
      router.route(raw);
    });
    webview.html = renderWebviewHtml({
      cspSource: webview.cspSource,
      nonce: createNonce(),
      scriptUri: webview.asWebviewUri(vscode.Uri.joinPath(assets, 'main.js')).toString(),
      styleUri: webview.asWebviewUri(vscode.Uri.joinPath(assets, 'main.css')).toString(),
    });
    panel.onDidDispose(() => {
      session.detach();
      OutboundLensPanel.current = undefined;
      logger.info('panel.disposed');
    });
    logger.info('panel.opened');
  }
}
