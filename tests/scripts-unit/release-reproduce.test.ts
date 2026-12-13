import { describe, expect, it } from 'vitest';
import { compareBuilds, main, type Build } from '../../scripts/release-reproduce.ts';
import { buildZip } from './lib/zip.ts';

/** Two builds of one revision must be the same, byte for byte (Feature 10, spec FR-005, SC-003). */

const ENTRIES = { 'extension/a.js': 'one', 'extension/b.js': 'two' };
const build = (vsix: Buffer, manifest?: string): Build => ({ vsix, ...(manifest && { manifest }) });
const same = build(buildZip(ENTRIES), '{}');

describe('compareBuilds', () => {
  it('finds nothing between identical builds', () => {
    expect(compareBuilds(same, build(buildZip(ENTRIES), '{}'))).toBeUndefined();
  });

  it.each([
    ['a changed byte', buildZip({ ...ENTRIES, 'extension/b.js': 'tWo' }), 'extension/b.js'],
    ['an extra entry', buildZip({ ...ENTRIES, 'extension/c.js': 'x' }), 'extension/c.js'],
    ['a missing entry', buildZip({ 'extension/a.js': 'one' }), 'extension/b.js'],
    ['another date', buildZip(ENTRIES, { dosTime: 1 }), 'extension/a.js'],
    ['another order', buildZip({ 'extension/b.js': 'two', 'extension/a.js': 'one' }), 'order'],
    ['another compression', buildZip(ENTRIES, { deflate: true }), 'bytes'],
  ])('names the first difference for %s', (_, other, name) => {
    expect(compareBuilds(same, build(other, '{}'))).toContain(name);
  });

  it('compares the manifests too', () => {
    expect(compareBuilds(same, build(buildZip(ENTRIES), '{ }'))).toContain('manifest');
  });
});

describe('the command', () => {
  const read =
    (builds: Record<string, Build>) =>
    (folder: string): Build => {
      const found = builds[folder];
      if (!found) throw new Error(`No package in ${folder}`);
      return found;
    };

  it('exits 0 for the same, 1 for a difference and 2 for a missing input', () => {
    const builds = { a: same, b: same, c: build(buildZip({ x: '1' })) };
    const quiet = (): void => undefined;
    expect(main(['a', 'b'], read(builds), quiet)).toBe(0);
    expect(main(['a', 'c'], read(builds), quiet)).toBe(1);
    expect(main(['a', 'missing'], read(builds), quiet)).toBe(2);
    expect(main(['a'], read(builds), quiet)).toBe(2);
  });
});
