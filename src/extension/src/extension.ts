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
import { editorColumn } from './scan/editor-column.ts';
import { settleFocus } from './scan/focus-settle.ts';
import { changedSince, realPath } from './scan/file-fingerprints.ts';
import { createSourceOpener, type ShowOptions } from './scan/open-source.ts';
import { ScanController, type ScanNotification } from './scan/scan-controller.ts';
import { watchWorkspaceChanges } from './scan/workspace-changes.ts';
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

/** Shows a file with the cursor at a position, both numbers counting from zero. */
function createEditorShower() {
  /** The column the inspector last opened a file in, which it uses again. */
  let besideColumn: vscode.ViewColumn | undefined;
  /** Counts what was asked for, so that an earlier file is not brought back over it. */
  let asked = 0;
  const forget = (): void => {
    asked += 1;
  };
  const show = async (
    document: vscode.TextDocument,
    line: number,
    column: number,
    { beside, keepFocus }: ShowOptions,
  ): Promise<void> => {
    forget();
    const mine = asked;
    const cursor = new vscode.Position(line, column);
    const options: vscode.TextDocumentShowOptions = {
      selection: new vscode.Range(cursor, cursor),
      preserveFocus: keepFocus,
    };
    if (beside) {
      const chosen = editorColumn(
        vscode.window.tabGroups.all.map((group) => group.viewColumn),
        OutboundLensPanel.column(),
        besideColumn,
      );
      options.viewColumn = chosen === 'beside' ? vscode.ViewColumn.Beside : chosen;
      options.preview = true;
    }
    const editor = await vscode.window.showTextDocument(document, options);
    if (beside) besideColumn = editor.viewColumn;
    // VS Code 1.149 can give the keyboard back to the panel a moment later (finding R-012).
    if (!keepFocus)
      void settleFocus(editor.viewColumn, OutboundLensPanel.column(), {
        activeColumn: () => vscode.window.tabGroups.activeTabGroup.viewColumn,
        showAgain: () =>
          vscode.window.showTextDocument(document, {
            ...options,
            ...(editor.viewColumn === undefined ? {} : { viewColumn: editor.viewColumn }),
          }),
        wait: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
        stale: () => mine !== asked,
      }).catch(() => undefined);
  };
  return { show, forget };
}

/** A notification that may offer to scan again. Settles when it is dismissed. */
async function notify(
  show: (message: string, ...buttons: string[]) => Thenable<string | undefined>,
  message: string,
  scanAgain: (() => void) | undefined,
): Promise<void> {
  const button = 'Scan again';
  const chosen = await show(`OutboundLens: ${message}`, ...(scanAgain ? [button] : []));
  if (chosen === button) scanAgain?.();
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
  const editorShower = createEditorShower();
  const sourceOpener = createSourceOpener<vscode.TextDocument>({
    results: scan,
    editor: {
      openTextDocument: (path) => vscode.workspace.openTextDocument(vscode.Uri.file(path)),
      showTextDocument: editorShower.show,
    },
    realPath,
    fileChanged: changedSince,
    showError: (message, scanAgain) => {
      void notify(
        (text, ...buttons) => vscode.window.showErrorMessage(text, ...buttons),
        message,
        scanAgain,
      );
    },
    showWarning: (message, scanAgain) => {
      void notify(
        (text, ...buttons) => vscode.window.showWarningMessage(text, ...buttons),
        message,
        scanAgain,
      );
    },
    scan: {
      isRunning: () => scan.status().state === 'running',
      start: () => {
        void scan.start();
      },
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
    editorShower.forget();
    OutboundLensPanel.show(context.extensionUri, session, router, logger);
  };

  // A running scan stops when the extension is turned off or the window closes (FR-013).
  const shutdown = (): void => {
    scan.cancel();
  };
  // The results may be out of date after a change the scan would notice; no scan starts (FR-002, FR-003).
  context.subscriptions.push(
    watchWorkspaceChanges({
      folders: () =>
        (vscode.workspace.workspaceFolders ?? [])
          .filter((folder) => folder.uri.scheme === 'file')
          .map((folder) => ({ path: folder.uri.fsPath })),
      watch: (folderPath, pattern, onEvent) => {
        const watcher = vscode.workspace.createFileSystemWatcher(
          new vscode.RelativePattern(vscode.Uri.file(folderPath), pattern),
        );
        const listeners = [
          watcher.onDidCreate((uri) => {
            onEvent(uri.fsPath);
          }),
          watcher.onDidChange((uri) => {
            onEvent(uri.fsPath);
          }),
          watcher.onDidDelete((uri) => {
            onEvent(uri.fsPath);
          }),
        ];
        return {
          dispose: () => {
            for (const listener of listeners) listener.dispose();
            watcher.dispose();
          },
        };
      },
      watchRemovals: (folderPath, onEvent) => {
        const watcher = vscode.workspace.createFileSystemWatcher(
          new vscode.RelativePattern(vscode.Uri.file(folderPath), '**'),
          true,
          true,
          false,
        );
        const listener = watcher.onDidDelete((uri) => {
          onEvent(uri.fsPath);
        });
        return {
          dispose: () => {
            listener.dispose();
            watcher.dispose();
          },
        };
      },
      resultsUse: (folderIndex, relativePath) => scan.resultsUse(folderIndex, relativePath),
      onFoldersChanged: (listener) => vscode.workspace.onDidChangeWorkspaceFolders(listener),
      markOutOfDate: () => {
        scan.markOutOfDate();
      },
      stopScan: shutdown,
    }),
    { dispose: shutdown },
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
    analyzerProcessId: () => client.lastProcessId(),
    shutdown,
    activationMs: () => activationMs,
  };
}

export function deactivate(): void {
  // Nothing to release here: a running scan is cancelled by a disposable on the subscriptions.
}
