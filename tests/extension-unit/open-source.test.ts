import { join } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import type { SourceFinding } from '@outboundlens/contracts';
import { Logger } from '../../src/extension/src/logging/logger.ts';
import { createRedactor } from '../../src/extension/src/logging/redactor.ts';
import { createSourceOpener } from '../../src/extension/src/scan/open-source.ts';

const FOLDER = join('/', 'work', 'shop');
const ID = '1123456789abcdef0123456789abcdef';

const finding: SourceFinding = {
  id: ID,
  groupKey: ID,
  status: 'confirmed',
  category: 'http-api',
  literalType: 'web_address',
  label: 'orders.invalid',
  maskedValue: 'https://orders.invalid/v1',
  patternId: 'http.baseAddress',
  api: 'HttpClient.BaseAddress',
  location: { filePath: 'src/Api/Orders.cs', line: 12, column: 5 },
  declaredAt: { filePath: 'src/Api/Endpoints.cs', line: 3, column: 41 },
  workspaceFolder: 0,
  isLocal: false,
  isGitIgnored: false,
};

function setup({ held = finding, lineCount = 100, unavailable = false } = {}) {
  const logs: string[] = [];
  const push = (line: string): void => {
    logs.push(line);
  };
  const document = { lineCount };
  const editor = {
    openTextDocument: vi.fn((_path: string) =>
      unavailable ? Promise.reject(new Error(`cannot open ${_path}`)) : Promise.resolve(document),
    ),
    showTextDocument: vi.fn(() => Promise.resolve()),
  };
  const showError = vi.fn();
  const opener = createSourceOpener({
    results: {
      sourceFinding: (workspaceFolder, findingId) =>
        workspaceFolder === held.workspaceFolder && findingId === held.id
          ? { finding: held, folderPath: FOLDER }
          : undefined,
    },
    editor,
    showError,
    logger: new Logger(
      { trace: push, debug: push, info: push, warn: push, error: push },
      createRedactor(),
    ),
  });
  return { opener, editor, document, showError, logs };
}

const request = { workspaceFolder: 0, findingId: ID, target: 'use' as const };

function expectNoPath(logs: string[]): void {
  const log = logs.join('\n');
  for (const part of ['Orders', 'Endpoints', 'src/Api', 'shop', 'work']) {
    expect(log).not.toContain(part);
  }
}

describe('opening the code behind a source reference', () => {
  it('opens the file at the line and column of the use', async () => {
    const { opener, editor, document, showError, logs } = setup();

    await opener.open(request);

    expect(editor.openTextDocument).toHaveBeenCalledWith(join(FOLDER, 'src/Api/Orders.cs'));
    // The editor counts from zero.
    expect(editor.showTextDocument).toHaveBeenCalledWith(document, 11, 4);
    expect(showError).not.toHaveBeenCalled();
    expectNoPath(logs);
  });

  it('opens where the value is declared when asked to', async () => {
    const { opener, editor, document } = setup();

    await opener.open({ ...request, target: 'declaration' });

    expect(editor.openTextDocument).toHaveBeenCalledWith(join(FOLDER, 'src/Api/Endpoints.cs'));
    expect(editor.showTextDocument).toHaveBeenCalledWith(document, 2, 40);
  });

  it.each([
    ['an id that is not held', { ...request, findingId: '2'.repeat(32) }],
    ['another workspace folder', { ...request, workspaceFolder: 1 }],
  ])('rejects %s, logging type and reason only', async (_name, payload) => {
    const { opener, editor, showError, logs } = setup();

    await opener.open(payload);

    expect(editor.openTextDocument).not.toHaveBeenCalled();
    expect(showError).not.toHaveBeenCalled();
    expect(logs).toEqual([
      'webview.message_rejected {"type":"webview/openSource","reason":"unknown_finding"}',
    ]);
  });

  it('rejects asking for a declaration that the reference does not have', async () => {
    const bare = { ...finding };
    delete bare.declaredAt;
    const { opener, editor, logs } = setup({ held: bare });

    await opener.open({ ...request, target: 'declaration' });

    expect(editor.openTextDocument).not.toHaveBeenCalled();
    expect(logs).toEqual([
      'webview.message_rejected {"type":"webview/openSource","reason":"no_declaration"}',
    ]);
  });

  it('never opens a file outside the scanned folder', async () => {
    const held = { ...finding, location: { filePath: '../secret.cs', line: 1, column: 1 } };
    const { opener, editor, logs } = setup({ held });

    await opener.open(request);

    expect(editor.openTextDocument).not.toHaveBeenCalled();
    expect(logs.join('\n')).toContain('"reason":"outside_workspace"');
    expect(logs.join('\n')).not.toContain('secret');
  });

  it('says so when the file can no longer be opened, without logging its path', async () => {
    const { opener, showError, logs } = setup({ unavailable: true });

    await opener.open(request);

    expect(showError).toHaveBeenCalledWith(
      'This file is no longer available. Scan the workspace again.',
    );
    expect(logs.join('\n')).toContain('source.open_failed');
    expectNoPath(logs);
  });

  it('opens at the last line when the file has become shorter', async () => {
    const { opener, editor, document } = setup({ lineCount: 5 });

    await opener.open(request);

    expect(editor.showTextDocument).toHaveBeenCalledWith(document, 4, 4);
  });
});
