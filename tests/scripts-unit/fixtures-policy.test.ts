import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { describe, expect, it } from 'vitest';
import { asRecord, readYaml, root } from './lib/workflows.ts';

/** Fixture repositories are sample inputs, isolated from everything else (data-model.md §3, FR-020). */

const CANARY = 'OUTBOUNDLENS_CANARY_SECRET_9f3c';
const fixturesDir = join(root, 'tests', 'fixtures');
const EXPECTED_FIXTURES = [
  'attribution',
  'basic-webapi',
  'classification',
  'config-discovery',
  'hostile',
  'source-discovery',
  'worker-with-tests',
];
const SKIP = new Set([
  'node_modules',
  'bin',
  'obj',
  'dist',
  '.git',
  'out',
  'artifacts',
  '.vscode-test',
]);

function walk(dir: string): string[] {
  if (!existsSync(dir)) return [];
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    if (SKIP.has(entry.name)) return [];
    const path = join(dir, entry.name);
    return entry.isDirectory() ? walk(path) : [path];
  });
}

const rel = (path: string): string => relative(root, path).split('\\').join('/');

describe('fixture policy', () => {
  it('provides the fixture repositories', () => {
    for (const name of EXPECTED_FIXTURES)
      expect(existsSync(join(fixturesDir, name)), name).toBe(true);
  });

  it('keeps fixtures SDK-only: no PackageReference and no package.json dependencies', () => {
    const files = walk(fixturesDir);
    const projects = files.filter((f) => /\.(cs|fs|vb)proj$|\.props$|\.targets$/.test(f));
    expect(projects.length).toBeGreaterThan(0);
    for (const project of projects) {
      expect(readFileSync(project, 'utf8'), rel(project)).not.toMatch(/<PackageReference\b/);
    }
    for (const manifest of files.filter((f) => f.endsWith('package.json'))) {
      const json = JSON.parse(readFileSync(manifest, 'utf8')) as Record<string, unknown>;
      for (const key of [
        'dependencies',
        'devDependencies',
        'optionalDependencies',
        'peerDependencies',
      ]) {
        expect(Object.keys(asRecord(json[key])), `${rel(manifest)} ${key}`).toEqual([]);
      }
    }
  });

  it('keeps fixtures out of the analyzer solution', () => {
    const slnx = readFileSync(join(root, 'src/analyzer/OutboundLens.Analyzer.slnx'), 'utf8');
    expect(slnx).not.toMatch(/fixtures/i);
  });

  it('excludes fixtures from CodeQL, Dependabot (npm and nuget), ESLint and Prettier', () => {
    const codeql = readYaml('.github/codeql/codeql-config.yml');
    expect(codeql['paths-ignore']).toContain('tests/fixtures/**');

    const updates = (
      readYaml('.github/dependabot.yml')['updates'] as Record<string, unknown>[]
    ).map(asRecord);
    for (const ecosystem of ['npm', 'nuget']) {
      const update = updates.find((u) => u['package-ecosystem'] === ecosystem);
      expect(update?.['exclude-paths'], ecosystem).toContain('tests/fixtures/**');
    }

    expect(readFileSync(join(root, 'eslint.config.mjs'), 'utf8')).toContain("'tests/fixtures/**'");
    expect(readFileSync(join(root, '.prettierignore'), 'utf8').split(/\r?\n/)).toContain(
      'tests/fixtures/',
    );
  });

  it('isolates fixtures from the repository build', () => {
    expect(readFileSync(join(fixturesDir, 'Directory.Build.props'), 'utf8')).toContain('<Project>');
    expect(readFileSync(join(fixturesDir, 'Directory.Packages.props'), 'utf8')).toMatch(
      /<ManagePackageVersionsCentrally>false<\/ManagePackageVersionsCentrally>/,
    );
  });

  it('plants the canary in the basic-webapi configuration', () => {
    const config = readFileSync(join(fixturesDir, 'basic-webapi', 'appsettings.json'), 'utf8');
    expect(config).toContain(CANARY);
    expect(config).toMatch(/%[A-Z_]+%/);
  });

  it('keeps the canary out of src/ and docs/', () => {
    const offenders = [...walk(join(root, 'src')), ...walk(join(root, 'docs'))].filter((f) =>
      readFileSync(f).includes(CANARY),
    );
    expect(offenders.map(rel)).toEqual([]);
  });
});
