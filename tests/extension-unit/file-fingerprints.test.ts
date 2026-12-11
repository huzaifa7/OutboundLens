import { mkdtemp, rm, utimes, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { changedSince, FileFingerprints } from '../../src/extension/src/scan/file-fingerprints.ts';

let folder: string;
const file = (name = 'a.cs'): string => join(folder, name);
const AN_HOUR = 3_600_000;

/** Writes a file as if it had been there since before the scan. */
async function existing(name: string, content: string): Promise<void> {
  await writeFile(file(name), content);
  const before = new Date(Date.now() - AN_HOUR);
  await utimes(file(name), before, before);
}

beforeEach(async () => {
  folder = await mkdtemp(join(tmpdir(), 'outboundlens-'));
});
afterEach(async () => {
  await rm(folder, { recursive: true, force: true });
});

describe('telling whether a file has changed since the scan', () => {
  const taken = async (name = 'a.cs', startedAt = Date.now() - 1000) => {
    const fingerprints = new FileFingerprints(startedAt);
    fingerprints.add(folder, 0, name);
    return fingerprints.of(0, name);
  };

  it('says not, for a file nobody has touched', async () => {
    await existing('a.cs', 'one');
    const fingerprint = await taken();

    expect(await changedSince(file(), fingerprint)).toBe(false);
  });

  it('says not, for a file saved again with the same contents', async () => {
    await existing('a.cs', 'one');
    const fingerprint = await taken();

    await writeFile(file(), 'one');

    expect(await changedSince(file(), fingerprint)).toBe(false);
  });

  it('says so, for a file edited since', async () => {
    await existing('a.cs', 'one');
    const fingerprint = await taken();

    await writeFile(file(), 'two');

    expect(await changedSince(file(), fingerprint)).toBe(true);
  });

  it('says so, for a file deleted since', async () => {
    await existing('a.cs', 'one');
    const fingerprint = await taken();

    await rm(file());

    expect(await changedSince(file(), fingerprint)).toBe(true);
  });

  it('says so, for a file written after the scan started', async () => {
    await writeFile(file(), 'one');
    const fingerprint = await taken('a.cs', Date.now() - AN_HOUR);

    expect(fingerprint?.modifiedDuringScan).toBe(true);
    expect(await changedSince(file(), fingerprint)).toBe(true);
  });

  it('says so, for a file that could not be read then', async () => {
    const fingerprint = await taken('missing.cs');
    await existing('missing.cs', 'here now');

    expect(fingerprint?.hash).toBeUndefined();
    expect(await changedSince(file('missing.cs'), fingerprint)).toBe(true);
  });

  it('says so, for a file no fingerprint was taken of', async () => {
    await existing('a.cs', 'one');

    expect(await changedSince(file(), undefined)).toBe(true);
  });
});

describe('taking fingerprints', () => {
  it('reads each file once, however many findings name it', async () => {
    await existing('a.cs', 'one');
    const read = vi.fn(() => Promise.resolve({ bytes: Buffer.from('one'), modified: 0 }));
    const fingerprints = new FileFingerprints(Date.now(), read);

    fingerprints.add(folder, 0, 'a.cs');
    fingerprints.add(folder, 0, 'a.cs');
    await fingerprints.of(0, 'a.cs');

    expect(read).toHaveBeenCalledTimes(1);
  });

  it('keeps files of different folders apart', async () => {
    const read = vi.fn((path: string) =>
      Promise.resolve({ bytes: Buffer.from(path), modified: 0 }),
    );
    const fingerprints = new FileFingerprints(Date.now(), read);

    fingerprints.add(join(folder, 'one'), 0, 'a.cs');
    fingerprints.add(join(folder, 'two'), 1, 'a.cs');

    expect((await fingerprints.of(0, 'a.cs'))?.hash).not.toBe(
      (await fingerprints.of(1, 'a.cs'))?.hash,
    );
  });

  it('reads only a few files at a time, and gets to all of them', async () => {
    let reading = 0;
    let most = 0;
    const fingerprints = new FileFingerprints(Date.now(), async () => {
      most = Math.max(most, ++reading);
      await new Promise((done) => setTimeout(done, 1));
      reading--;
      return { bytes: Buffer.from('x'), modified: 0 };
    });

    for (let i = 0; i < 40; i++) fingerprints.add(folder, 0, `${String(i)}.cs`);
    const all = await Promise.all(
      Array.from({ length: 40 }, (_, i) => fingerprints.of(0, `${String(i)}.cs`)),
    );

    expect(all.every((f) => f?.hash !== undefined)).toBe(true);
    expect(most).toBeLessThanOrEqual(8);
  });

  it('never fails, and never reads outside the folder', async () => {
    const read = vi.fn(() => Promise.reject(new Error('no')));
    const fingerprints = new FileFingerprints(Date.now(), read);

    fingerprints.add(folder, 0, 'a.cs');
    fingerprints.add(folder, 0, '../outside.cs');

    expect(await fingerprints.of(0, 'a.cs')).toEqual({ modifiedDuringScan: false });
    expect(await fingerprints.of(0, '../outside.cs')).toBeUndefined();
    expect(read).toHaveBeenCalledTimes(1);
  });
});
