import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { parse as parseYaml } from 'yaml';

// Constitution VI: every direct dependency is vetted in docs/dependencies.md before adoption.

const root = resolve(import.meta.dirname, '../..');

type Ecosystem = 'npm' | 'nuget' | 'actions';

interface RegisterRow {
  ecosystem: Ecosystem;
  name: string;
  licence: string;
}

const sectionEcosystem: Record<string, Ecosystem> = {
  npm: 'npm',
  nuget: 'nuget',
  'github actions': 'actions',
};

function readRegister(): RegisterRow[] {
  const text = readFileSync(join(root, 'docs/dependencies.md'), 'utf8');
  const rows: RegisterRow[] = [];
  let ecosystem: Ecosystem | undefined;
  for (const line of text.split(/\r?\n/)) {
    const heading = /^##\s+(.+)$/.exec(line);
    if (heading?.[1] !== undefined) {
      ecosystem = sectionEcosystem[heading[1].trim().toLowerCase()];
      continue;
    }
    if (ecosystem === undefined) continue;
    const row = /^\|\s*`([^`]+)`\s*\|(.*)\|\s*$/.exec(line);
    if (row?.[1] === undefined || row[2] === undefined) continue;
    const cells = row[2].split('|').map((c) => c.trim());
    rows.push({ ecosystem, name: row[1], licence: cells[1] ?? '' });
  }
  return rows;
}

function packageJsonFiles(): string[] {
  const files = [join(root, 'package.json')];
  const srcDir = join(root, 'src');
  for (const entry of readdirSync(srcDir, { withFileTypes: true })) {
    const candidate = join(srcDir, entry.name, 'package.json');
    if (entry.isDirectory() && existsSync(candidate)) files.push(candidate);
  }
  return files;
}

function npmDependencies(): string[] {
  const names = new Set<string>();
  for (const file of packageJsonFiles()) {
    const manifest = JSON.parse(readFileSync(file, 'utf8')) as {
      dependencies?: Record<string, string>;
      devDependencies?: Record<string, string>;
    };
    for (const deps of [manifest.dependencies, manifest.devDependencies]) {
      for (const [name, spec] of Object.entries(deps ?? {})) {
        // Workspace-internal packages are first-party, not third-party dependencies.
        if (name.startsWith('@outboundlens/') || spec.startsWith('file:')) continue;
        names.add(name);
      }
    }
  }
  return [...names].sort();
}

function nugetDependencies(): string[] {
  const text = readFileSync(join(root, 'Directory.Packages.props'), 'utf8');
  return [...text.matchAll(/<PackageVersion\s+Include="([^"]+)"/g)].map((m) => m[1] ?? '').sort();
}

function actionDependencies(): string[] {
  const dir = join(root, '.github/workflows');
  if (!existsSync(dir)) return [];
  const names = new Set<string>();
  const collect = (node: unknown): void => {
    if (Array.isArray(node)) {
      node.forEach(collect);
    } else if (node !== null && typeof node === 'object') {
      for (const [key, value] of Object.entries(node)) {
        if (key === 'uses' && typeof value === 'string' && !value.startsWith('./')) {
          const [ref] = value.split('@');
          const [owner, repo] = (ref ?? '').split('/');
          names.add(`${owner ?? ''}/${repo ?? ''}`);
        } else {
          collect(value);
        }
      }
    }
  };
  for (const file of readdirSync(dir).filter((f) => /\.ya?ml$/.test(f))) {
    collect(parseYaml(readFileSync(join(dir, file), 'utf8')));
  }
  return [...names].sort();
}

describe('dependency vetting register (docs/dependencies.md)', () => {
  const register = readRegister();
  const registered = (ecosystem: Ecosystem): Set<string> =>
    new Set(register.filter((r) => r.ecosystem === ecosystem).map((r) => r.name));

  it('has a row for every direct npm dependency', () => {
    const missing = npmDependencies().filter((n) => !registered('npm').has(n));
    expect(missing).toEqual([]);
  });

  it('has a row for every NuGet PackageVersion', () => {
    const missing = nugetDependencies().filter((n) => !registered('nuget').has(n));
    expect(missing).toEqual([]);
  });

  it('has a row for every GitHub Action used by a workflow', () => {
    const missing = actionDependencies().filter((n) => !registered('actions').has(n));
    expect(missing).toEqual([]);
  });

  it('names a licence on every row', () => {
    const unlicensed = register.filter((r) => r.licence === '').map((r) => r.name);
    expect(register.length).toBeGreaterThan(0);
    expect(unlicensed).toEqual([]);
  });
});
