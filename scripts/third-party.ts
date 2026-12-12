/**
 * Lists every third-party component shipped in the panel: name, version and licence (Feature 9,
 * spec FR-024, research R10). Reads the bundle's legal file and the list of sources in its map, then
 * each component's own `package.json`. Run by hand after `npm run build`:
 *
 *   node scripts/third-party.ts
 *
 * Exits 1 if a component has no readable licence.
 */
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

export interface Component {
  readonly name: string;
  readonly version: string;
  readonly licence: string;
}

/** The package a path inside `node_modules` belongs to: `a/b.js` is `a`, `@s/a/b.js` is `@s/a`. */
export function packageNameOf(modulePath: string): string | undefined {
  const parts = modulePath.replaceAll('\\', '/').split('/');
  const at = parts.lastIndexOf('node_modules');
  const rest = at < 0 ? parts : parts.slice(at + 1);
  const [first, second] = rest;
  if (first === undefined || first === '' || first === '.' || first === '..') return undefined;
  return first.startsWith('@') ? (second === undefined ? undefined : `${first}/${second}`) : first;
}

/** Names found in the legal file (lines `pkg/path:` that start a comment block). */
export function namesInLegalFile(legal: string): string[] {
  const names: string[] = [];
  for (const line of legal.split(/\r?\n/)) {
    const match = /^([@\w][^\s:]*):$/.exec(line);
    const name = match?.[1] === undefined ? undefined : packageNameOf(match[1]);
    if (name !== undefined) names.push(name);
  }
  return names;
}

/** Names of the packages behind the source files of a source map. Our own sources are skipped. */
export function namesInSources(sources: readonly string[]): string[] {
  return sources
    .filter((source) => source.replaceAll('\\', '/').includes('node_modules/'))
    .map(packageNameOf)
    .filter((name): name is string => name !== undefined);
}

/** Everything shipped, once each and in order. */
export function shippedNames(legal: string, sources: readonly string[]): string[] {
  return [...new Set([...namesInLegalFile(legal), ...namesInSources(sources)])].sort();
}

interface PackageJson {
  version?: string;
  license?: string;
  licenses?: { type?: string }[];
}

/** Reads each component's version and licence from its `package.json` under `modulesDir`. */
export function describeComponents(names: readonly string[], modulesDir: string): Component[] {
  return names.map((name) => {
    const file = path.join(modulesDir, name, 'package.json');
    if (!existsSync(file)) return { name, version: '?', licence: '?' };
    const json = JSON.parse(readFileSync(file, 'utf8')) as PackageJson;
    const licence = json.license ?? json.licenses?.map((entry) => entry.type ?? '?').join(' OR ');
    return { name, version: json.version ?? '?', licence: licence ?? '?' };
  });
}

export function table(components: readonly Component[]): string {
  return [
    '| component | version | licence |',
    '| --- | --- | --- |',
    ...components.map((c) => `| ${c.name} | ${c.version} | ${c.licence} |`),
  ].join('\n');
}

const ROOT = path.resolve(import.meta.dirname, '..');

function main(): void {
  const dist = path.join(ROOT, 'src', 'extension', 'dist', 'webview');
  const legalFile = path.join(dist, 'main.js.LEGAL.txt');
  const mapFile = path.join(dist, 'main.js.map');
  if (!existsSync(mapFile)) throw new Error('Run `npm run build` first.');
  const legal = existsSync(legalFile) ? readFileSync(legalFile, 'utf8') : '';
  const { sources } = JSON.parse(readFileSync(mapFile, 'utf8')) as { sources: string[] };
  const components = describeComponents(
    shippedNames(legal, sources),
    path.join(ROOT, 'node_modules'),
  );
  console.log(table(components));
  const unknown = components.filter((c) => c.licence === '?' || c.version === '?');
  for (const c of unknown) console.error(`No licence or version found for ${c.name}`);
  if (unknown.length > 0) process.exitCode = 1;
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) main();
