import assert from 'node:assert/strict';
import { writeFileSync } from 'node:fs';
import type { Context } from 'mocha';
import { openOutboundLens } from '../editor-support/harness.ts';
import { cancelScan, scanEnded, startScan, waitUntilGone } from './lifecycle-support.ts';

/** SC-004: the analysis ends and nothing is left running within this long of cancelling. */
const CANCEL_LIMIT_MS = 3000;

const pause = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));

/** How long a whole scan of the large workspace took, from its analyzer starting. */
let scanMs = 0;
const figures: Record<string, number> = {};

describe('cancelling a scan of the large workspace (FR-011, SC-004)', () => {
  before(async () => {
    const api = await openOutboundLens();
    await api.whenPanelReady();
    // A whole scan first: it says how far "the middle" and "just before the end" are, and it leaves
    // earlier results, which a cancelled refresh must keep.
    await startScan(api);
    const started = performance.now();
    await scanEnded(api);
    scanMs = performance.now() - started;
    const status = api.scanStatus();
    assert.equal(status.state, 'complete', JSON.stringify(status));
    assert.ok((status.summary?.filesAnalysed ?? 0) > 1000, 'the large workspace should be large');
    assert.ok(
      scanMs > 2000,
      `a scan of the large workspace should take seconds: ${String(scanMs)} ms`,
    );
  });

  after(() => {
    // Read by the performance record.
    const file = process.env['OUTBOUNDLENS_LIFECYCLE_FIGURES'];
    if (file)
      writeFileSync(file, JSON.stringify({ scanMs: Math.round(scanMs), ...figures }, null, 2));
  });

  /**
   * Cancels a refresh `fraction` of the way through a scan's usual length. A scan that ends before that
   * is skipped, not passed: the test says nothing about cancelling then.
   */
  async function cancelAt(context: Context, name: string, fraction: number): Promise<void> {
    const api = await openOutboundLens();
    const earlierAt = api.scanStatus().resultsAt;
    const pid = await startScan(api);
    await pause(fraction * scanMs);
    if (api.scanStatus().state !== 'running') {
      context.skip();
      return;
    }
    const asked = performance.now();
    cancelScan(api);

    await waitUntilGone(pid, CANCEL_LIMIT_MS);
    figures[name] = Math.round(performance.now() - asked);
    await scanEnded(api, CANCEL_LIMIT_MS);
    const status = api.scanStatus();
    assert.equal(status.state, 'cancelled', JSON.stringify(status));
    // Earlier results stay, labelled and dated; what the cancelled scan found is not shown.
    assert.equal(status.showingEarlierResults, true);
    assert.equal(status.resultsAt, earlierAt);
  }

  it('stops just after it starts', async function () {
    await cancelAt(this, 'start', 0);
  });

  it('stops in the middle', async function () {
    await cancelAt(this, 'middle', 0.5);
  });

  it('stops just before the end', async function () {
    await cancelAt(this, 'end', 0.7);
  });

  it('scans normally afterwards', async () => {
    const api = await openOutboundLens();

    await startScan(api);
    await scanEnded(api);

    const status = api.scanStatus();
    assert.equal(status.state, 'complete', JSON.stringify(status));
    assert.equal(status.showingEarlierResults, undefined);
  });

  it('leaves no analyzer behind when the extension is turned off during a scan (FR-013)', async () => {
    const api = await openOutboundLens();
    const pid = await startScan(api);

    api.shutdown();

    figures['shutdown'] = Math.round(await waitUntilGone(pid, CANCEL_LIMIT_MS));
  });
});
