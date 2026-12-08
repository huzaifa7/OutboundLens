import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

/** Tests are never retried to hide failures (FR-029a, research R10). */

const root = resolve(import.meta.dirname, '../..');
const read = (path: string): string => readFileSync(join(root, path), 'utf8');

/** Packages that retry or quarantine xUnit tests. */
const RETRY_PACKAGES = [
  'xRetry',
  'xRetry.v3',
  'Xunit.Retry',
  'Xunit.Flaky',
  'Xunit.SkippableFact',
  'Meziantou.Xunit.ParallelTestFramework',
];

/** The marker the root aggregates log for a component that does not exist yet (T044). */
export const SKIP_MARKER = 'not yet present';

describe('test configuration policy', () => {
  it('vitest.config.ts sets retry: 0 globally and in every project', () => {
    const text = read('vitest.config.ts');
    expect(text.match(/retry:\s*0/g)?.length).toBeGreaterThanOrEqual(4);
    expect(text).not.toMatch(/retry:\s*[1-9]/);
  });

  it('.vscode-test.mjs, once present, sets Mocha retries: 0', () => {
    if (!existsSync(join(root, '.vscode-test.mjs'))) return;
    const text = read('.vscode-test.mjs');
    expect(text).toMatch(/retries:\s*0/);
    expect(text).not.toMatch(/retries:\s*[1-9]/);
  });

  it('Directory.Packages.props references no xUnit retry package', () => {
    const text = read('Directory.Packages.props');
    for (const name of RETRY_PACKAGES) expect(text).not.toContain(`"${name}"`);
  });

  // Expected to fail while components are legitimately skipped. T094 turns this into a normal `it`.
  it.fails('no "not yet present" skips remain', () => {
    const sources = [
      read('package.json'),
      ...readdirSync(join(root, 'scripts'))
        .filter((f) => f.endsWith('.ts'))
        .map((f) => read(`scripts/${f}`)),
    ];
    expect(sources.filter((s) => s.includes(SKIP_MARKER))).toEqual([]);
  });
});
