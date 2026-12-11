import { mkdir, mkdtemp, realpath, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import type { ConfigurationFinding, SourceFinding } from '@outboundlens/contracts';
import { Logger } from '../../src/extension/src/logging/logger.ts';
import { createRedactor } from '../../src/extension/src/logging/redactor.ts';
import type { FileFingerprint } from '../../src/extension/src/scan/file-fingerprints.ts';
import { createSourceOpener } from '../../src/extension/src/scan/open-source.ts';

const FOLDER = join('/', 'work', 'shop');
const ID = '1123456789abcdef0123456789abcdef';
const CONFIG_ID = '0123456789abcdef0123456789abcdef';
const UNAVAILABLE = 'This file is no longer available. Scan the workspace again.';
const CHANGED = 'This file has changed since the scan, so the line may no longer be right.';

const finding: SourceFinding = {
  id: ID,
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

const setting: ConfigurationFinding = {
  id: CONFIG_ID,
  status: 'confirmed',
  kind: 'web_address',
  label: 'orders.invalid',
  maskedValue: 'https://orders.invalid',
  location: { filePath: 'src/Api/appsettings.json', line: 7, column: 3 },
  workspaceFolder: 0,
  configKeyPath: 'OrdersApi:BaseUrl',
  isLocal: false,
  isGitIgnored: false,
};

interface Options {
  held?: SourceFinding | ConfigurationFinding;
  folderPath?: string;
  lineCount?: number;
  unavailable?: boolean;
  unsaved?: boolean;
  changed?: boolean;
  scanning?: boolean;
  realPath?: (path: string) => Promise<string>;
}

function setup({
  held = finding,
  folderPath = FOLDER,
  lineCount = 100,
  unavailable = false,
  unsaved = false,
  changed = false,
  scanning = false,
  realPath = (path) => Promise.resolve(path),
}: Options = {}) {
  const logs: string[] = [];
  const push = (line: string): void => {
    logs.push(line);
  };
  const document = { lineCount, isDirty: unsaved };
  const editor = {
    openTextDocument: vi.fn((_path: string) =>
      unavailable ? Promise.reject(new Error(`cannot open ${_path}`)) : Promise.resolve(document),
    ),
    showTextDocument: vi.fn(() => Promise.resolve()),
  };
  const fingerprint: FileFingerprint = { hash: 'abc', modifiedDuringScan: false };
  const fingerprintOf = vi.fn(() => Promise.resolve(fingerprint));
  const fileChanged = vi.fn(() => Promise.resolve(changed));
  const showError = vi.fn<(message: string, scanAgain: (() => void) | undefined) => void>();
  const warnings: { message: string; scanAgain?: () => void }[] = [];
  const showWarning = (message: string, scanAgain?: () => void): void => {
    warnings.push({ message, ...(scanAgain && { scanAgain }) });
  };
  const scan = { isRunning: () => scanning, start: vi.fn() };
  const opener = createSourceOpener({
    results: {
      finding: (workspaceFolder, findingId) =>
        workspaceFolder === held.workspaceFolder && findingId === held.id
          ? { finding: held, folderPath, fingerprint: fingerprintOf }
          : undefined,
    },
    editor,
    realPath,
    fileChanged,
    showError,
    showWarning,
    scan,
    logger: new Logger(
      { trace: push, debug: push, info: push, warn: push, error: push },
      createRedactor(),
    ),
  });
  return { opener, editor, document, showError, warnings, scan, logs, fingerprintOf, fileChanged };
}

const request = { workspaceFolder: 0, findingId: ID, target: 'use' as const };
const configRequest = { ...request, findingId: CONFIG_ID };
/** Where and how the file is shown when nothing else is asked for. */
const AS_BEFORE = { beside: false, keepFocus: false };

function expectNoPath(logs: string[]): void {
  const log = logs.join('\n');
  for (const part of ['Orders', 'Endpoints', 'appsettings', 'src/Api', 'shop', 'work', 'abc']) {
    expect(log).not.toContain(part);
  }
}

/** Lets the check for changes, which nothing waits for, finish. */
const settled = (): Promise<void> => new Promise((done) => setTimeout(done));

describe('opening the evidence behind a finding', () => {
  it('opens the file at the line and column of the use', async () => {
    const { opener, editor, document, showError, logs } = setup();

    await opener.open(request);

    expect(editor.openTextDocument).toHaveBeenCalledWith(join(FOLDER, 'src/Api/Orders.cs'));
    // The editor counts from zero.
    expect(editor.showTextDocument).toHaveBeenCalledWith(document, 11, 4, AS_BEFORE);
    expect(showError).not.toHaveBeenCalled();
    expectNoPath(logs);
  });

  it('opens where the value is declared when asked to', async () => {
    const { opener, editor, document, fingerprintOf } = setup();

    await opener.open({ ...request, target: 'declaration' });

    expect(editor.openTextDocument).toHaveBeenCalledWith(join(FOLDER, 'src/Api/Endpoints.cs'));
    expect(editor.showTextDocument).toHaveBeenCalledWith(document, 2, 40, AS_BEFORE);
    expect(fingerprintOf).toHaveBeenCalledWith('src/Api/Endpoints.cs');
  });

  it('opens a configuration entry at its line', async () => {
    const { opener, editor, document } = setup({ held: setting });

    await opener.open(configRequest);

    expect(editor.openTextDocument).toHaveBeenCalledWith(join(FOLDER, 'src/Api/appsettings.json'));
    expect(editor.showTextDocument).toHaveBeenCalledWith(document, 6, 2, AS_BEFORE);
  });

  it.each([
    ['no line', { filePath: 'src/Api/appsettings.json' }, 0, 0],
    ['no column', { filePath: 'src/Api/appsettings.json', line: 7 }, 6, 0],
  ])('goes as near as is known with %s', async (_, location, line, column) => {
    const { opener, editor, document } = setup({ held: { ...setting, location } });

    await opener.open(configRequest);

    expect(editor.showTextDocument).toHaveBeenCalledWith(document, line, column, AS_BEFORE);
  });

  it('opens at the last line when the file has become shorter', async () => {
    const { opener, editor, document } = setup({ lineCount: 5 });

    await opener.open(request);

    expect(editor.showTextDocument).toHaveBeenCalledWith(document, 4, 4, AS_BEFORE);
  });

  it.each([
    [{ placement: 'beside' as const }, { beside: true, keepFocus: false }],
    [
      { placement: 'beside' as const, keepFocus: true },
      { beside: true, keepFocus: true },
    ],
    [{ placement: 'same' as const, keepFocus: false }, AS_BEFORE],
  ])('shows it as asked: %j', async (asked, how) => {
    const { opener, editor, document } = setup();

    await opener.open({ ...request, ...asked });

    expect(editor.showTextDocument).toHaveBeenCalledWith(document, 11, 4, how);
  });
});

describe('what is not opened', () => {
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

  it.each([
    ['a reference that has none', { ...finding, declaredAt: undefined }, request],
    ['a configuration entry', setting, configRequest],
  ])('rejects asking for the declaration of %s', async (_, held, payload) => {
    const bare = JSON.parse(JSON.stringify(held)) as SourceFinding;
    const { opener, editor, logs } = setup({ held: bare });

    await opener.open({ ...payload, target: 'declaration' });

    expect(editor.openTextDocument).not.toHaveBeenCalled();
    expect(logs).toEqual([
      'webview.message_rejected {"type":"webview/openSource","reason":"no_declaration"}',
    ]);
  });

  it('never opens a file outside the scanned folder, and says it cannot be opened', async () => {
    const held = { ...finding, location: { filePath: '../secret.cs', line: 1, column: 1 } };
    const { opener, editor, showError, logs } = setup({ held });

    await opener.open(request);

    expect(editor.openTextDocument).not.toHaveBeenCalled();
    expect(showError).toHaveBeenCalledWith(UNAVAILABLE, expect.any(Function));
    expect(logs.join('\n')).toContain('"reason":"outside_workspace"');
    expect(logs.join('\n')).not.toContain('secret');
  });

  it('does not follow a link out of the folder', async () => {
    const root = await mkdtemp(join(tmpdir(), 'outboundlens-'));
    try {
      const folder = join(root, 'workspace');
      const outside = join(root, 'outside');
      await mkdir(folder);
      await mkdir(outside);
      await writeFile(join(outside, 'secret.cs'), 'x');
      // A junction needs no special rights on Windows; elsewhere the type is ignored.
      await symlink(outside, join(folder, 'linked'), 'junction');
      const held = { ...finding, location: { filePath: 'linked/secret.cs', line: 1, column: 1 } };
      const { opener, editor, showError, logs } = setup({
        held,
        folderPath: folder,
        realPath: realpath,
      });

      await opener.open(request);

      expect(editor.openTextDocument).not.toHaveBeenCalled();
      expect(showError).toHaveBeenCalledWith(UNAVAILABLE, expect.any(Function));
      expect(logs.join('\n')).toContain('"reason":"outside_workspace"');
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });

  // VS Code keeps a document it has shown, so opening a deleted file can still succeed.
  it('says so when the file has been deleted, even if the editor still holds it', async () => {
    const { opener, editor, showError, warnings, logs } = setup({
      changed: true,
      realPath: (path) =>
        path === FOLDER ? Promise.resolve(path) : Promise.reject(new Error('no such file')),
    });

    await opener.open(request);
    await settled();

    expect(showError).toHaveBeenCalledWith(UNAVAILABLE, expect.any(Function));
    expect(editor.showTextDocument).not.toHaveBeenCalled();
    expect(warnings).toHaveLength(0);
    expect(logs.join('\n')).toContain('source.open_failed');
    expectNoPath(logs);
  });

  it('says so when the file can no longer be opened, and offers a new scan', async () => {
    const { opener, showError, scan, logs } = setup({
      unavailable: true,
      realPath: () => Promise.reject(new Error('gone')),
    });

    await opener.open(request);

    expect(showError).toHaveBeenCalledWith(UNAVAILABLE, expect.any(Function));
    showError.mock.calls[0]?.[1]?.();
    expect(scan.start).toHaveBeenCalledTimes(1);
    expect(logs.join('\n')).toContain('source.open_failed');
    expectNoPath(logs);
  });

  it('does not offer a new scan while one is running', async () => {
    const { opener, showError } = setup({ unavailable: true, scanning: true });

    await opener.open(request);

    expect(showError).toHaveBeenCalledWith(UNAVAILABLE, undefined);
  });
});

describe('a file that has changed since the scan', () => {
  it('is opened at the recorded line, with a warning that offers a new scan', async () => {
    const { opener, editor, document, warnings, scan, fileChanged, logs } = setup({
      changed: true,
    });

    await opener.open(request);
    await settled();

    expect(editor.showTextDocument).toHaveBeenCalledWith(document, 11, 4, AS_BEFORE);
    expect(fileChanged).toHaveBeenCalledWith(join(FOLDER, 'src/Api/Orders.cs'), {
      hash: 'abc',
      modifiedDuringScan: false,
    });
    expect(warnings.map((w) => w.message)).toEqual([CHANGED]);
    warnings[0]?.scanAgain?.();
    expect(scan.start).toHaveBeenCalledTimes(1);
    expectNoPath(logs);
  });

  it('includes one with unsaved edits', async () => {
    const { opener, warnings } = setup({ unsaved: true });

    await opener.open(request);
    await settled();

    expect(warnings).toHaveLength(1);
  });

  it('is not warned about when it is as the scan read it', async () => {
    const { opener, warnings } = setup();

    await opener.open(request);
    await settled();

    expect(warnings).toHaveLength(0);
  });

  // A warning leaves the screen without VS Code saying so, and VS Code replaces an identical
  // one rather than stacking it, so none is held back (F6 FR-029).
  it('is warned about every time, whether or not the last warning was dismissed', async () => {
    const { opener, warnings } = setup({ changed: true });

    await opener.open(request);
    await settled();
    await opener.open(request);
    await settled();

    expect(warnings.map((w) => w.message)).toEqual([CHANGED, CHANGED]);
  });

  it('is warned about separately from another changed file', async () => {
    const { opener, warnings } = setup({ changed: true });

    await opener.open(request);
    await opener.open({ ...request, target: 'declaration' });
    await settled();

    expect(warnings).toHaveLength(2);
  });

  it('is warned about without the offer while a scan is running', async () => {
    const { opener, warnings } = setup({ changed: true, scanning: true });

    await opener.open(request);
    await settled();

    expect(warnings[0]).toBeDefined();
    expect(warnings[0]).not.toHaveProperty('scanAgain');
  });
});
