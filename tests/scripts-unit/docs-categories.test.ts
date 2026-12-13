import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

/** The documented categories are the contract's, both ways (Feature 10, spec FR-016). */

const root = path.resolve(import.meta.dirname, '../..');
const read = (file: string): string => readFileSync(path.join(root, file), 'utf8');

const DISPLAY: Record<string, string> = {
  'http-api': 'HTTP/API',
  database: 'Database',
  messaging: 'Messaging',
  cache: 'Cache',
  storage: 'Storage',
  other: 'Other / Unclassified',
};

/** The first column of the table under `## Categories`. */
function listed(page: string): string[] {
  const section = read(page).split(/^## Categories\r?$/m)[1];
  if (section === undefined) throw new Error(`${page} has no "## Categories" section`);
  const rows = (section.split(/^## /m)[0] ?? '').split(/\r?\n/).filter((l) => l.startsWith('|'));
  return rows.slice(2).map((row) => (row.split('|')[1] ?? '').trim());
}

const contract = (
  JSON.parse(read('src/contracts/schemas/category.schema.json')) as { enum: string[] }
).enum;

describe('the documented categories', () => {
  it('have a display name for every value of the contract, and no other', () => {
    expect(Object.keys(DISPLAY).sort()).toEqual([...contract].sort());
  });

  it.each(['docs/dependency-classification.md', 'docs/supported.md'])(
    'are complete in %s',
    (page) => {
      expect(listed(page).sort(), `categories listed in ${page}`).toEqual(
        contract.map((value) => DISPLAY[value] ?? value).sort(),
      );
    },
  );
});
