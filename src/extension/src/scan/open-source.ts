import { join } from 'node:path';
import type { OpenSourcePayload } from '@outboundlens/contracts';
import type { Logger } from '../logging/logger.ts';
import type { FileFingerprint } from './file-fingerprints.ts';
import { isInside } from './inside.ts';
import type { HeldFinding } from './scan-controller.ts';

const UNAVAILABLE = 'This file is no longer available. Scan the workspace again.';
const CHANGED = 'This file has changed since the scan, so the line may no longer be right.';

export interface ShowOptions {
  /** Beside OutboundLens, rather than where files normally open. */
  beside: boolean;
  /** Leave the keyboard where it is. */
  keepFocus: boolean;
}

export interface SourceOpenerDeps<Document extends { lineCount: number; isDirty: boolean }> {
  results: {
    finding(workspaceFolder: number, findingId: string): HeldFinding | undefined;
  };
  editor: {
    openTextDocument(path: string): PromiseLike<Document>;
    /** Shows the document with the cursor there; both numbers count from zero. */
    showTextDocument(
      document: Document,
      line: number,
      column: number,
      options: ShowOptions,
    ): PromiseLike<unknown>;
  };
  /** Where a path really leads, following any links. */
  realPath: (path: string) => Promise<string>;
  fileChanged: (path: string, fingerprint: FileFingerprint | undefined) => Promise<boolean>;
  /** `scanAgain` is absent when a new scan is not to be offered. */
  showError: (message: string, scanAgain: (() => void) | undefined) => void;
  /** Takes no focus. */
  showWarning: (message: string, scanAgain: (() => void) | undefined) => void;
  scan: { isRunning(): boolean; start(): void };
  logger: Logger;
}

/**
 * Handles `webview/openSource` (F6 contracts/source-navigation.md). The Webview names a finding;
 * the path and position come only from the results the host holds. No path is ever logged.
 */
export function createSourceOpener<Document extends { lineCount: number; isDirty: boolean }>(
  deps: SourceOpenerDeps<Document>,
): { open(payload: OpenSourcePayload): Promise<void> } {
  const reject = (reason: string): void => {
    deps.logger.rejected('webview.message_rejected', 'webview/openSource', reason);
  };
  const offer = (): (() => void) | undefined =>
    deps.scan.isRunning()
      ? undefined
      : () => {
          deps.scan.start();
        };
  const unavailable = (): void => {
    deps.showError(UNAVAILABLE, offer());
  };

  /**
   * Warns every time. A warning leaves the screen without VS Code saying so, which makes holding
   * one back unsafe, and VS Code replaces an identical one rather than stacking it.
   */
  const warnIfChanged = async (held: HeldFinding, filePath: string, document: Document) => {
    const path = join(held.folderPath, filePath);
    const changed =
      document.isDirty || (await deps.fileChanged(path, await held.fingerprint(filePath)));
    if (changed) deps.showWarning(CHANGED, offer());
  };

  return {
    async open({ workspaceFolder, findingId, target, placement, keepFocus }) {
      const held = deps.results.finding(workspaceFolder, findingId);
      if (!held) {
        reject('unknown_finding');
        return;
      }
      const { finding } = held;
      const location =
        target === 'use'
          ? finding.location
          : 'declaredAt' in finding
            ? finding.declaredAt
            : undefined;
      if (!location) {
        reject('no_declaration');
        return;
      }
      const path = join(held.folderPath, location.filePath);
      const outside = (): void => {
        reject('outside_workspace');
        unavailable();
      };
      if (!isInside(held.folderPath, path)) {
        outside();
        return;
      }

      let document: Document;
      try {
        // Fails for a file that has gone. Opening it might not: VS Code keeps what it has shown.
        const real = await deps.realPath(path);
        if (!isInside(await deps.realPath(held.folderPath), real)) {
          outside();
          return;
        }
        document = await deps.editor.openTextDocument(path);
        const line = Math.max(0, Math.min(location.line ?? 1, document.lineCount) - 1);
        const column = location.line === undefined ? 0 : Math.max(0, (location.column ?? 1) - 1);
        await deps.editor.showTextDocument(document, line, column, {
          beside: placement === 'beside',
          keepFocus: keepFocus === true,
        });
      } catch (error) {
        // The editor's message names the file, so only the kind of error is kept.
        deps.logger.warn('source.open_failed', {
          errorType: error instanceof Error ? error.name : typeof error,
        });
        unavailable();
        return;
      }
      // Not waited for: comparing the file must not hold up the next one.
      void warnIfChanged(held, location.filePath, document);
    },
  };
}
