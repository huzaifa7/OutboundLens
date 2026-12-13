import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

/** The pages that say what is supported, kept private and reported (spec FR-012 to FR-018). */

const root = path.resolve(import.meta.dirname, '../..');
const read = (file: string): string => {
  const at = path.join(root, file);
  return existsSync(at) ? readFileSync(at, 'utf8') : '';
};

/** The text under the `##` heading that holds `word`. */
function section(page: string, word: string): string {
  const parts = read(page).split(/^## /m).slice(1);
  return parts.find((part) => (part.split(/\r?\n/)[0] ?? '').toLowerCase().includes(word)) ?? '';
}

describe('docs/supported.md', () => {
  it.each([
    ['repositor', 'application-attribution.md'],
    ['configuration', 'configuration-discovery.md'],
    ['exclu', 'configuration-discovery.md'],
    ['detect', 'source-discovery.md'],
    ['categor', 'dependency-classification.md'],
    ['limit', 'evidence/performance.md'],
  ])('has a section on %s that links to %s', (word, target) => {
    expect(section('docs/supported.md', word), `section on ${word}`).toContain(target);
  });

  it('says among the limits that analysis is static and uncertainty is shown', () => {
    const limits = section('docs/supported.md', 'limit').toLowerCase();
    for (const word of ['static', 'ambiguous', 'shared', 'unresolved']) {
      expect(limits, word).toContain(word);
    }
  });

  it('takes a size from the performance record of each of Features 5 to 9', () => {
    for (const feature of ['006', '007', '008', '009', '010']) {
      expect(read('docs/supported.md')).toMatch(
        new RegExp(`specs/${feature}-[a-z-]+/evidence/performance\\.md`),
      );
    }
  });
});

describe('the privacy and reporting pages', () => {
  it.each([
    ['docs/privacy.md', 'What runs on your machine'],
    ['docs/privacy.md', 'What is stored'],
    ['docs/privacy.md', 'What is logged'],
    ['docs/privacy.md', 'What leaves your machine'],
    ['docs/reporting-problems.md', 'The diagnostic output'],
    ['docs/reporting-problems.md', 'Before you share it'],
    ['docs/reporting-problems.md', 'Where to report'],
    ['docs/reporting-problems.md', 'What to include'],
  ])('%s has the heading "%s"', (page, heading) => {
    expect(read(page)).toMatch(new RegExp(`^## ${heading}\\r?$`, 'm'));
  });
});
