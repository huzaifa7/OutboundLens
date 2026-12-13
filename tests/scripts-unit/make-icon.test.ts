import { existsSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { root } from './lib/workflows.ts';

/** The committed listing icon (Feature 10, research R4): the Marketplace takes a PNG, not an SVG. */
describe('the icon', () => {
  const file = join(root, 'src', 'extension', 'media', 'icon.png');

  it('is a 256 by 256 PNG, kept small', () => {
    expect(existsSync(file)).toBe(true);
    const png = readFileSync(file);
    expect(png.subarray(0, 8).toString('hex')).toBe('89504e470d0a1a0a');
    expect([png.readUInt32BE(16), png.readUInt32BE(20)]).toEqual([256, 256]);
    expect(statSync(file).size).toBeLessThan(50_000);
  });

  it('has its source beside the documentation', () => {
    expect(existsSync(join(root, 'docs', 'media', 'source', 'icon.svg'))).toBe(true);
  });
});
