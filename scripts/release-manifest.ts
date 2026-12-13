/**
 * `npm run release:manifest` (Feature 10, contracts/release-manifest.md): writes
 * artifacts/outboundlens-<version>.manifest.json, the list of the package's contents with checksums,
 * the revision it was built from and the third-party components in it.
 *
 *   npm run release:manifest [-- --allow-dirty]
 *
 * Exit codes: 0 written, 1 a rule of the contract failed, 2 the package or an input is missing.
 */
import { execFileSync } from 'node:child_process';
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { parseArgs } from './lib/args.ts';
import { isMain } from './lib/is-main.ts';
import { describeZip, readZipEntry, sha256 } from './lib/zip-entries.ts';
import { shippedComponents, type Shipped } from './third-party.ts';

export interface ManifestInput {
  vsix: Buffer;
  /** The full commit id, or `local` for a tree with uncommitted changes. */
  revision: string;
  /** The commit's time, in seconds since 1970. */
  time: number;
  thirdParty: readonly Shipped[];
}

const byName = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);

/** The manifest's text; the same input gives the same bytes. */
export function buildManifest({ vsix, revision, time, thirdParty }: ManifestInput): string {
  const entries = describeZip(vsix)
    .map((entry) => ({ path: entry.name, size: entry.size, sha256: entry.sha256 }))
    .sort((a, b) => byName(a.path, b.path));
  for (const { path: name } of entries) {
    if (name.startsWith('/') || /^[A-Za-z]:/.test(name) || name.split(/[\\/]/).includes('..'))
      throw new Error(`An entry has a path that is absolute or leaves the package: ${name}`);
  }
  const { version, preview } = JSON.parse(
    readZipEntry(vsix, 'extension/package.json').toString('utf8'),
  ) as { version: string; preview?: boolean };
  const manifest = {
    schemaVersion: 1,
    version,
    preview: preview === true,
    revision,
    buildTime: new Date(time * 1000).toISOString().replace('.000Z', 'Z'),
    package: { name: `outboundlens-${version}.vsix`, sha256: sha256(vsix) },
    entries,
    thirdParty: thirdParty
      .map(({ name, version: v, licence, source }) => ({ name, version: v, licence, source }))
      .sort((a, b) => byName(a.source, b.source) || byName(a.name, b.name)),
  };
  return `${JSON.stringify(manifest, null, 2)}\n`;
}

export interface ManifestDeps {
  readPackage(): Buffer;
  revision(): string;
  commitTime(): number;
  isDirty(): boolean;
  thirdParty(): Shipped[];
  write(name: string, content: string): void;
}

export function main(
  argv: readonly string[],
  deps: ManifestDeps,
  print: (line: string) => void,
): number {
  const parsed = parseArgs(argv, { values: [], flags: ['--allow-dirty'] });
  if (!parsed.ok) {
    print(parsed.error);
    return 2;
  }
  let input: ManifestInput;
  try {
    const dirty = deps.isDirty();
    if (dirty && !parsed.flags.has('--allow-dirty')) {
      print(
        'The working tree has uncommitted changes, so no commit names the source of this package. ' +
          'Commit them, or pass --allow-dirty to write a manifest marked "local".',
      );
      return 1;
    }
    input = {
      vsix: deps.readPackage(),
      revision: dirty ? 'local' : deps.revision(),
      time: deps.commitTime(),
      thirdParty: deps.thirdParty(),
    };
  } catch (error) {
    print(error instanceof Error ? error.message : String(error));
    return 2;
  }
  try {
    const text = buildManifest(input);
    const { version } = JSON.parse(text) as { version: string };
    const name = `outboundlens-${version}.manifest.json`;
    deps.write(name, text);
    print(`Wrote ${name} (revision ${input.revision})`);
    return 0;
  } catch (error) {
    print(error instanceof Error ? error.message : String(error));
    return 1;
  }
}

const ROOT = path.resolve(import.meta.dirname, '..');
const ARTIFACTS = path.join(ROOT, 'artifacts');

function git(...args: string[]): string {
  return execFileSync('git', args, { cwd: ROOT, encoding: 'utf8' }).trim();
}

/** The one package in `folder`. */
export function onlyPackage(folder: string): Buffer {
  const found = readdirSync(folder).filter((f) => f.endsWith('.vsix'));
  const [name] = found;
  if (name === undefined || found.length > 1)
    throw new Error(`Expected one VSIX in ${folder}, found ${String(found.length)}`);
  return readFileSync(path.join(folder, name));
}

const real: ManifestDeps = {
  readPackage: () => onlyPackage(ARTIFACTS),
  revision: () => git('rev-parse', 'HEAD'),
  commitTime: () => Number(process.env['SOURCE_DATE_EPOCH'] ?? git('log', '-1', '--format=%ct')),
  isDirty: () => git('status', '--porcelain') !== '',
  thirdParty: () => shippedComponents(ROOT),
  write: (name, content) => {
    writeFileSync(path.join(ARTIFACTS, name), content);
  },
};

if (isMain(import.meta.url)) {
  process.exitCode = main(process.argv.slice(2), real, (line) => {
    console.log(line);
  });
}
