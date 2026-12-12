import assert from 'node:assert/strict';
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { monitorEventLoopDelay } from 'node:perf_hooks';
import { join } from 'node:path';
import * as vscode from 'vscode';
import { openOutboundLens } from '../editor-support/harness.ts';
import { scanEnded, startScan } from './lifecycle-support.ts';

/** SC-003: the editor never waits longer than this for the extension, beyond what it does at rest. */
const LIMIT_MS = 200;

/** Measures how long the extension host's event loop is held up while `during` runs. */
async function worstDelayMs(during: () => Promise<void>): Promise<number> {
  const histogram = monitorEventLoopDelay({ resolution: 10 });
  histogram.enable();
  try {
    await during();
  } finally {
    histogram.disable();
  }
  return histogram.max / 1e6;
}

const pause = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));

describe('keeping the editor responsive (FR-010, FR-027, SC-003)', () => {
  it('is not held up for more than 200 ms during a scan of the large workspace', async () => {
    const api = await openOutboundLens();
    await api.whenPanelReady();
    const baseline = await worstDelayMs(() => pause(3000));

    const worst = await worstDelayMs(async () => {
      await startScan(api);
      await scanEnded(api);
    });

    assert.equal(api.scanStatus().state, 'complete', JSON.stringify(api.scanStatus()));
    const outFile = process.env['OUTBOUNDLENS_RESPONSIVENESS_FIGURES'];
    if (outFile) writeFileSync(outFile, JSON.stringify({ baselineMs: baseline, scanMs: worst }));
    assert.ok(
      worst - baseline <= LIMIT_MS,
      `held up for ${worst.toFixed(0)} ms during the scan, against ${baseline.toFixed(0)} ms at rest`,
    );
  });

  it('is not held up while thousands of files change at once, as in a branch switch', async () => {
    const api = await openOutboundLens();
    const root = vscode.workspace.workspaceFolders?.[0]?.uri.fsPath;
    assert.ok(root, 'the large workspace is open');
    const dir = join(root, 'src');
    const files = readdirSync(dir, { recursive: true, encoding: 'utf8' })
      .filter((file) => file.endsWith('.cs'))
      .slice(0, 1200)
      .map((file) => join(dir, file));
    const baseline = await worstDelayMs(() => pause(2000));

    const worst = await worstDelayMs(async () => {
      // Rewritten with the same content: the files change, the fixture does not.
      for (const file of files) writeFileSync(file, readFileSync(file));
      await pause(4000);
    });

    assert.ok(
      worst - baseline <= LIMIT_MS,
      `held up for ${worst.toFixed(0)} ms during the changes, against ${baseline.toFixed(0)} ms at rest`,
    );
    assert.equal(api.scanStatus().state, 'complete', 'no scan was started by the changes');
    assert.equal(api.scanStatus().outOfDate, true, 'the results are marked out of date, once');
  });
});
