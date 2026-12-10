import { isAbsolute, join, relative, sep } from 'node:path';
import type { OpenSourcePayload, SourceFinding } from '@outboundlens/contracts';
import type { Logger } from '../logging/logger.ts';

const UNAVAILABLE = 'This file is no longer available. Scan the workspace again.';

export interface SourceOpenerDeps<Document extends { lineCount: number }> {
  results: {
    sourceFinding(
      workspaceFolder: number,
      findingId: string,
    ): { finding: SourceFinding; folderPath: string } | undefined;
  };
  editor: {
    openTextDocument(path: string): PromiseLike<Document>;
    /** Shows the document with the cursor there; both numbers count from zero. */
    showTextDocument(document: Document, line: number, column: number): PromiseLike<unknown>;
  };
  showError: (message: string) => void;
  logger: Logger;
}

/**
 * Handles `webview/openSource` (contracts/webview-source-messages.md). The Webview names a finding;
 * the path and position come only from the results the host holds. No path is ever logged.
 */
export function createSourceOpener<Document extends { lineCount: number }>(
  deps: SourceOpenerDeps<Document>,
): { open(payload: OpenSourcePayload): Promise<void> } {
  const reject = (reason: string): void => {
    deps.logger.rejected('webview.message_rejected', 'webview/openSource', reason);
  };

  return {
    async open({ workspaceFolder, findingId, target }) {
      const held = deps.results.sourceFinding(workspaceFolder, findingId);
      if (!held) {
        reject('unknown_finding');
        return;
      }
      const location = target === 'use' ? held.finding.location : held.finding.declaredAt;
      if (!location) {
        reject('no_declaration');
        return;
      }
      const path = join(held.folderPath, location.filePath);
      const inside = relative(held.folderPath, path);
      if (inside === '..' || inside.startsWith(`..${sep}`) || isAbsolute(inside)) {
        reject('outside_workspace');
        return;
      }

      try {
        const document = await deps.editor.openTextDocument(path);
        const line = Math.max(0, Math.min(location.line, document.lineCount) - 1);
        await deps.editor.showTextDocument(document, line, location.column - 1);
      } catch (error) {
        // The editor's message names the file, so only the kind of error is kept.
        deps.logger.warn('source.open_failed', {
          errorType: error instanceof Error ? error.name : typeof error,
        });
        deps.showError(UNAVAILABLE);
      }
    },
  };
}
