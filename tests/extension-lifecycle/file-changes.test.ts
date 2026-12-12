import assert from 'node:assert/strict';
import { mkdirSync, readFileSync, renameSync, rmSync, unlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import * as vscode from 'vscode';
import { openOutboundLens, waitFor } from '../editor-support/harness.ts';
import type { OutboundLensTestApi } from '../../src/extension/src/test-api.ts';
import { scanEnded, startScan } from './lifecycle-support.ts';

/** SC-007: the notice appears within this long of a change to a file the scan reads. */
const NOTICE_LIMIT_MS = 5000;

const pause = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * A scan from a clean state: changes that the file watcher has not reported yet would otherwise land
 * during the scan and, rightly, mark its results. Waits for them, then scans.
 */
async function freshScan(api: OutboundLensTestApi): Promise<void> {
  await pause(3000);
  await startScan(api);
  await scanEnded(api);
  const status = api.scanStatus();
  assert.equal(status.state, 'complete', JSON.stringify(status));
  assert.equal(status.outOfDate, undefined, JSON.stringify(status));
}

/** Files the scan finds results in, so that the results depend on the folder that holds them. */
function withEvidence(folder: string): void {
  writeFileSync(
    join(folder, 'appsettings.json'),
    '{ "Api": { "Url": "https://temporary.invalid" } }',
  );
  writeFileSync(
    join(folder, 'Client.cs'),
    'class Temporary { string u = "https://temporary-code.invalid/items"; }\n',
  );
}

function root(): string {
  const folder = vscode.workspace.workspaceFolders?.[0]?.uri.fsPath;
  assert.ok(folder, 'the large workspace is open');
  return folder;
}

describe('files that change while, and after, a scan (FR-014, FR-025, SC-007)', () => {
  it('finishes a scan with a stated outcome when files are deleted, moved and edited during it', async () => {
    const api = await openOutboundLens();
    await api.whenPanelReady();
    await freshScan(api);
    const dir = join(root(), 'src', 'Svc001');
    const gone = join(dir, 'Client3.cs');
    const moved = join(dir, 'Client4.cs');
    const edited = join(dir, 'Client5.cs');
    const keep = {
      gone: readFileSync(gone),
      moved: readFileSync(moved),
      edited: readFileSync(edited),
    };
    try {
      await startScan(api);
      unlinkSync(gone);
      renameSync(moved, join(dir, 'Client4.moved.txt'));
      writeFileSync(edited, `${keep.edited.toString()}\n// changed during the scan\n`);
      await scanEnded(api);

      const status = api.scanStatus();
      assert.ok(['complete', 'partial'].includes(status.state), JSON.stringify(status));
      // The files changed while it read, so the results may already be old.
      assert.equal(status.outOfDate, true, JSON.stringify(status));
    } finally {
      writeFileSync(gone, keep.gone);
      rmSync(join(dir, 'Client4.moved.txt'), { force: true });
      writeFileSync(moved, keep.moved);
      writeFileSync(edited, keep.edited);
    }
    // And it can be scanned again afterwards, clearing the mark.
    await freshScan(api);
  });

  it('says nothing for build output and vendor folders, and starts no scan', async () => {
    const api = await openOutboundLens();
    await freshScan(api);
    const dir = join(root(), 'src', 'Svc002');
    for (const folder of ['bin', 'obj', 'node_modules']) {
      mkdirSync(join(dir, folder), { recursive: true });
      writeFileSync(join(dir, folder, 'Built.cs'), '// build output\n');
      writeFileSync(join(dir, folder, 'appsettings.json'), '{}');
    }
    writeFileSync(join(dir, 'Model.g.cs'), '// generated\n');
    writeFileSync(join(dir, 'README.md'), 'notes\n');
    try {
      await pause(NOTICE_LIMIT_MS + 1000);

      assert.equal(api.scanStatus().outOfDate, undefined, JSON.stringify(api.scanStatus()));
      assert.equal(api.scanStatus().state, 'complete');
    } finally {
      for (const folder of ['bin', 'obj', 'node_modules'])
        rmSync(join(dir, folder), { recursive: true, force: true });
      rmSync(join(dir, 'Model.g.cs'), { force: true });
      rmSync(join(dir, 'README.md'), { force: true });
    }
  });

  it('marks the results out of date within 5 s of a change to a settings file, without scanning', async () => {
    const api = await openOutboundLens();
    await freshScan(api);
    const file = join(root(), 'src', 'Svc003', 'appsettings.json');
    const before = readFileSync(file);
    const resultsAt = api.scanStatus().resultsAt;
    try {
      writeFileSync(file, `${before.toString()}\n`);
      const started = performance.now();

      await waitFor(
        () => (api.scanStatus().outOfDate ? true : undefined),
        NOTICE_LIMIT_MS,
        'the notice',
      );

      assert.ok(performance.now() - started <= NOTICE_LIMIT_MS);
      const status = api.scanStatus();
      assert.equal(status.state, 'complete', 'no scan was started');
      assert.equal(status.resultsAt, resultsAt, 'the results themselves are the same');
    } finally {
      writeFileSync(file, before);
    }
  });

  it('marks the results out of date when a folder of source files is deleted', async () => {
    const api = await openOutboundLens();
    await freshScan(api);
    const folder = join(root(), 'src', 'Svc004', 'Temporary');
    mkdirSync(folder, { recursive: true });
    withEvidence(folder);
    await freshScan(api);

    rmSync(folder, { recursive: true, force: true });

    await waitFor(
      () => (api.scanStatus().outOfDate ? true : undefined),
      NOTICE_LIMIT_MS,
      'the notice after the folder was deleted',
    );
  });

  it('marks the results out of date when a folder of source files is moved', async () => {
    const api = await openOutboundLens();
    await freshScan(api);
    const folder = join(root(), 'src', 'Svc005', 'Elsewhere');
    mkdirSync(folder, { recursive: true });
    withEvidence(folder);
    await freshScan(api);

    try {
      renameSync(folder, join(root(), 'src', 'Svc005', 'Elsewhere.moved'));
      await waitFor(
        () => (api.scanStatus().outOfDate ? true : undefined),
        NOTICE_LIMIT_MS,
        'the notice after the folder was moved',
      );
    } finally {
      rmSync(join(root(), 'src', 'Svc005', 'Elsewhere.moved'), { recursive: true, force: true });
      rmSync(folder, { recursive: true, force: true });
    }
  });
});
