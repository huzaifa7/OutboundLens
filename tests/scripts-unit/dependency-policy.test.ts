import { describe, expect, it } from 'vitest';
import { asRecord, jobs, readYaml, steps } from './lib/workflows.ts';

/** FR-010, FR-011, research R11–R12. */

const ALLOW_LICENSES = [
  'MIT',
  'Apache-2.0',
  'BSD-2-Clause',
  'BSD-3-Clause',
  'ISC',
  '0BSD',
  'CC0-1.0',
  'Unlicense',
  'BlueOak-1.0.0',
  'Python-2.0',
  'CC-BY-4.0',
];

describe('dependency-review.yml', () => {
  const action = (): Record<string, unknown> => {
    const job =
      jobs(readYaml('.github/workflows/dependency-review.yml'))['dependency-review'] ?? {};
    const step = steps(job).find((s) =>
      String(s['uses']).startsWith('actions/dependency-review-action@'),
    );
    expect(step, 'dependency-review-action step').toBeDefined();
    return asRecord(step?.['with']);
  };

  it('fails on high severity or above', () => {
    expect(action()['fail-on-severity']).toBe('high');
  });

  it('allows exactly the research R11 licence list', () => {
    const value = action()['allow-licenses'];
    const list = (typeof value === 'string' ? value.split(',') : (value as string[]))
      .map((l) => l.trim())
      .filter(Boolean);
    expect(list.sort()).toEqual([...ALLOW_LICENSES].sort());
  });

  it('does not comment on the pull request (contents: read only)', () => {
    expect(action()['comment-summary-in-pr']).toBe('never');
  });
});

describe('.github/dependabot.yml', () => {
  const config = (): Record<string, unknown> => readYaml('.github/dependabot.yml');
  const updates = (): Record<string, unknown>[] => (config()['updates'] as unknown[]).map(asRecord);

  it('is version 2 and covers npm, nuget and github-actions', () => {
    expect(config()['version']).toBe(2);
    expect(
      updates()
        .map((u) => u['package-ecosystem'])
        .sort(),
    ).toEqual(['github-actions', 'npm', 'nuget']);
  });

  it('checks weekly from the repository root', () => {
    for (const update of updates()) {
      expect(update['directory']).toBe('/');
      expect(asRecord(update['schedule'])['interval']).toBe('weekly');
    }
  });

  it('excludes the fixtures from npm and nuget updates', () => {
    for (const update of updates().filter((u) => u['package-ecosystem'] !== 'github-actions')) {
      expect(update['exclude-paths']).toEqual(['tests/fixtures/**']);
    }
  });

  it('groups minor and patch updates per ecosystem', () => {
    for (const update of updates()) {
      const groups = Object.values(asRecord(update['groups'])).map(asRecord);
      expect(
        groups.some(
          (g) => JSON.stringify(g['update-types']) === JSON.stringify(['minor', 'patch']),
        ),
      ).toBe(true);
    }
  });

  // @types/node follows .nvmrc; typescript waits for typescript-eslint support; mocha waits for
  // @vscode/test-cli, which bundles its own mocha 11 (a root-only bump would change nothing);
  // jsdom 30+ needs a newer Node 24 minor than the documented minimum.
  it.each(['@types/node', 'typescript', 'mocha', 'jsdom'])(
    'ignores semver-major updates of %s, which are taken by hand',
    (name) => {
      const npm = updates().find((u) => u['package-ecosystem'] === 'npm') ?? {};
      const ignores = (npm['ignore'] as unknown[] | undefined)?.map(asRecord) ?? [];
      expect(ignores).toContainEqual({
        'dependency-name': name,
        'update-types': ['version-update:semver-major'],
      });
    },
  );
});
