import { describe, expect, it } from 'vitest';
import { settleFocus } from '../../src/extension/src/scan/focus-settle.ts';

/**
 * VS Code 1.149 can make the group of the OutboundLens panel the active one again a moment after a
 * file has opened beside it (finding R-012). The file is shown again, once the panel's group has
 * been seen to take over; nothing else is touched.
 */
function setup(activeAfter: (number | undefined)[], staleAfter = Infinity) {
  const log: string[] = [];
  let check = 0;
  let waits = 0;
  const run = (file: number | undefined, panel: number | undefined) =>
    settleFocus(file, panel, {
      activeColumn: () => activeAfter[Math.min(check++, activeAfter.length - 1)],
      showAgain: () => {
        log.push('show');
        return Promise.resolve();
      },
      stale: () => waits > staleAfter,
      wait: (ms) => {
        waits += 1;
        log.push(`wait ${String(ms)}`);
        return Promise.resolve();
      },
    });
  return { log, run };
}

describe('keeping the keyboard in the file that was opened', () => {
  it('does nothing when the file stays active', async () => {
    const { log, run } = setup([2, 2]);
    expect(await run(2, 1)).toBe(0);
    expect(log.filter((l) => l === 'show')).toEqual([]);
  });

  it('shows the file again when the panel took the focus back', async () => {
    const { log, run } = setup([1, 2]);
    expect(await run(2, 1)).toBe(1);
    expect(log).toEqual(['wait 200', 'show', 'wait 200']);
  });

  it('shows it again each time the panel takes over, at most twice', async () => {
    const { run } = setup([1, 1]);
    expect(await run(2, 1)).toBe(2);
  });

  it('leaves a third group the person moved to alone', async () => {
    const { log, run } = setup([3, 3]);
    expect(await run(2, 1)).toBe(0);
    expect(log.filter((l) => l === 'show')).toEqual([]);
  });

  it('does nothing when the columns are not known', async () => {
    const { log, run } = setup([1, 1]);
    expect(await run(undefined, 1)).toBe(0);
    expect(await run(2, undefined)).toBe(0);
    expect(log).toEqual([]);
  });

  it('does nothing when the file opened in the panel’s own group', async () => {
    const { log, run } = setup([1, 1]);
    expect(await run(1, 1)).toBe(0);
    expect(log).toEqual([]);
  });

  it('stops once something else was opened or OutboundLens was asked for', async () => {
    const { log, run } = setup([1, 1], 0);
    expect(await run(2, 1)).toBe(0);
    expect(log).toEqual(['wait 200']);
  });
});
