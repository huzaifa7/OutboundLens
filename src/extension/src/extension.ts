import { join } from 'node:path';
import * as vscode from 'vscode';
import { AnalyzerClient } from './analyzer/analyzer-client.ts';
import { killProcessTree, runToCompletion, spawnProcess } from './analyzer/child-process.ts';
import { buildAnalyzerEnvironment } from './analyzer/environment.ts';
import { locateRuntime } from './analyzer/runtime-locator.ts';
import { Logger, type LogSink } from './logging/logger.ts';
import { createRedactor } from './logging/redactor.ts';
import { GraphViewStore } from './panel/graph-view-store.ts';
import { HostSession } from './panel/host-session.ts';
import { MessageRouter } from './panel/message-router.ts';
import { OutboundLensPanel } from './panel/panel.ts';
import { createSourceOpener } from './scan/open-source.ts';
import { ScanController, type ScanNotification } from './scan/scan-controller.ts';
import type { OutboundLensTestApi } from './test-api.ts';

export type { OutboundLensTestApi } from './test-api.ts';

const MAX_CAPTURED_LINES = 5000;

/** Set by the esbuild banner as the bundle's first statement (esbuild.mjs); absent outside the bundle. */
declare const __outboundLensBundleStart: number | undefined;

/** Milliseconds from the bundle starting to evaluate until now: VS Code's notion of activation time. */
function sinceBundleStart(): number | undefined {
  return typeof __outboundLensBundleStart === 'number'
    ? performance.now() - __outboundLensBundleStart
    : undefined;
}

/** Writes to the channel and, outside production, keeps a copy for the test harnesses. */
function captureSink(channel: LogSink, lines: string[]): LogSink {
  const tee =
    (write: (message: string) => void) =>
    (message: string): void => {
      write(message);
      if (lines.length < MAX_CAPTURED_LINES) lines.push(message);
    };
  return {
    trace: tee((m) => {
      channel.trace(m);
    }),
    debug: tee((m) => {
      channel.debug(m);
    }),
    info: tee((m) => {
      channel.info(m);
    }),
    warn: tee((m) => {
      channel.warn(m);
    }),
    error: tee((m) => {
      channel.error(m);
    }),
  };
}

/** A cancellable notification that stays open until the scan closes it. */
function showScanProgress(cancel: () => void): ScanNotification {
  let report: ((message: string) => void) | undefined;
  let close = (): void => undefined;
  const closed = new Promise<void>((resolve) => {
    close = resolve;
  });
  void vscode.window.withProgress(
    {
      location: vscode.ProgressLocation.Notification,
      title: 'OutboundLens: scanning workspace',
      cancellable: true,
    },
    (progress, token) => {
      report = (message) => {
        progress.report({ message });
      };
      token.onCancellationRequested(cancel);
      return closed;
    },
  );
  return {
    report: ({ filesAnalysed, findingsSoFar }) => {
      report?.(`${String(filesAnalysed)} files analysed, ${String(findingsSoFar)} results`);
    },
    close: () => {
      close();
    },
  };
}

export function activate(context: vscode.ExtensionContext): OutboundLensTestApi {
  const channel = vscode.window.createOutputChannel('OutboundLens', { log: true });
  context.subscriptions.push(channel);
  const captured: string[] = [];
  const sink =
    context.extensionMode === vscode.ExtensionMode.Production
      ? channel
      : captureSink(channel, captured);
  const logger = new Logger(
    sink,
    createRedactor({ environmentValues: Object.values(process.env) }),
  );

  const environment = (): Record<string, string> => buildAnalyzerEnvironment(process.env);
  const client = new AnalyzerClient({
    analyzerPath: context.asAbsolutePath(join('dist', 'analyzer', 'OutboundLens.Analyzer.dll')),
    cwd: context.extensionPath,
    spawn: spawnProcess,
    killTree: killProcessTree,
    environment,
    logger,
    locateRuntime: () =>
      locateRuntime({
        // User or machine settings only: a workspace can never choose the executable (FR-023b).
        configuredPath: () =>
          vscode.workspace.getConfiguration('outboundLens').inspect<string>('dotnetPath')
            ?.globalValue,
        run: runToCompletion,
        environment,
      }),
  });
  const onDiagnostic = (diagnostic: { message: string }): void => {
    void vscode.window.showErrorMessage(`OutboundLens: ${diagnostic.message}`);
  };
  const scan = new ScanController({
    analyzer: client,
    workspaceFolders: () =>
      (vscode.workspace.workspaceFolders ?? [])
        .filter((folder) => folder.uri.scheme === 'file')
        .map((folder) => ({ name: folder.name, path: folder.uri.fsPath })),
    logger,
    onDiagnostic,
    showProgress: showScanProgress,
  });
  const sourceOpener = createSourceOpener<vscode.TextDocument>({
    results: scan,
    editor: {
      openTextDocument: (path) => vscode.workspace.openTextDocument(vscode.Uri.file(path)),
      showTextDocument: (document, line, column) => {
        const cursor = new vscode.Position(line, column);
        return vscode.window.showTextDocument(document, {
          selection: new vscode.Range(cursor, cursor),
        });
      },
    },
    showError: (message) => {
      void vscode.window.showErrorMessage(`OutboundLens: ${message}`);
    },
    logger,
  });
  const graphView = new GraphViewStore();
  const session = new HostSession({
    analyzer: client,
    scan,
    sourceOpener,
    graphView,
    logger,
    onDiagnostic,
  });
  const router = new MessageRouter(session, logger);
  const openPanel = (): void => {
    OutboundLensPanel.show(context.extensionUri, session, router, logger);
  };

  context.subscriptions.push(
    vscode.commands.registerCommand('outboundLens.open', openPanel),
    vscode.commands.registerCommand('outboundLens.scan', () => {
      openPanel();
      // Not awaited: the command returns once the scan has started, and the panel follows it.
      void scan.start();
    }),
  );
  const activationMs = sinceBundleStart();
  logger.info('extension.activated', {
    mode: vscode.ExtensionMode[context.extensionMode],
    activationMs: activationMs === undefined ? null : Math.round(activationMs),
  });

  return {
    whenPanelReady: () => session.whenReady(),
    pingWebview: () => session.ping(),
    lastAnalyzerHealth: () => session.lastAnalyzerHealth(),
    graphView: () => graphView.get(),
    whenScanFinished: () => (scan.status().state === 'running' ? scan.start() : Promise.resolve()),
    scanStatus: () => scan.status(),
    scanResults: () => scan.results(),
    injectRawWebviewMessage: (raw) => router.route(raw),
    logOutput: () => [...captured],
    activationMs: () => activationMs,
  };
}

export function deactivate(): void {
  // Nothing to release: analyzer processes are per request and end with it.
}
