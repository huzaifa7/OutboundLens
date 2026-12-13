import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { checkListing } from '../../scripts/lib/listing.ts';

/** The listing page says what a person needs before installing (Feature 10, spec FR-019, FR-021). */

const root = path.resolve(import.meta.dirname, '../..');
const page = readFileSync(path.join(root, 'src/extension/README.md'), 'utf8');
const without = (from: string | RegExp): string => page.replace(from, '');

describe('the listing page', () => {
  it('passes its own check', () => {
    expect(checkListing(root, page)).toEqual([]);
  });

  it('says everything without its pictures', () => {
    const bare = without(/!\[[^\]]*\]\([^)]*\)/g);
    expect(checkListing(root, bare).filter((p) => !p.includes('picture'))).toEqual([]);
  });

  it.each([
    ['the early-release status', /early release/gi],
    ['the sample folder', /shop-demo/g],
    ['the heading the runtime message links to', /^## Requirements/gm],
    ['the open command', /OutboundLens: Open/g],
    ['the scan command', /OutboundLens: Scan Workspace/g],
    ['the editor version', /1\.149/g],
    ['the runtime', /\.NET 10/g],
    ['restricted mode', /Restricted Mode/g],
    ['virtual workspaces', /virtual workspaces/gi],
    ['the web editor', /for the Web/g],
    ['the supported operating systems', /Windows and Linux/g],
    ['that macOS is not verified', /macOS/g],
    ['the privacy page', /docs\/privacy\.md/g],
    ['the supported page', /docs\/supported\.md/g],
    ['the issue tracker', /\/issues/g],
    ['the version', /0\.1\.0/g],
  ])('fails when %s is missing', (_, text) => {
    expect(checkListing(root, without(text))).not.toEqual([]);
  });

  it('fails on fewer than three pictures, or a short description', () => {
    expect(checkListing(root, without(/!\[[^\]]*\]\([^)]*graph[^)]*\)/g)).join(' ')).toContain(
      'picture',
    );
    expect(checkListing(root, page.replace(/!\[[^\]]*\]/, '![Graph]')).join(' ')).toContain(
      'describe',
    );
  });
});
