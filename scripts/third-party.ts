/**
 * Lists every third-party component shipped in the package: name, version and licence (Feature 9,
 * spec FR-024, research R10; Feature 10, research R14). The panel's npm packages come from the
 * bundle's legal file and source map; the analyzer's NuGet packages from its dependency list and
 * each package's `.nuspec`. Run by hand after `npm run build`:
 *
 *   node scripts/third-party.ts
 *
 * Exits 1 if a component has no readable licence, or a shipped assembly is not accounted for.
 */
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { homedir } from 'node:os';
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

/** A component with the text its licence asks to be passed on. */
export interface Shipped extends Component {
  readonly source: 'npm' | 'nuget';
  readonly text: string;
}

/** The licence text for packages that name MIT but carry no licence file. */
const MIT_TERMS = `Permission is hereby granted, free of charge, to any person obtaining a copy of this software and
associated documentation files (the "Software"), to deal in the Software without restriction,
including without limitation the rights to use, copy, modify, merge, publish, distribute,
sublicense, and/or sell copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all copies or
substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING BUT
NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND
NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM,
DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM, OUT
OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.`;

export interface Deps {
  libraries: Record<string, { type: string }>;
  targets: Record<string, Record<string, { runtime?: Record<string, object> }>>;
}

function licenceFile(folder: string): string | undefined {
  if (!existsSync(folder)) return undefined;
  const name = readdirSync(folder).find((f) => /^(licen[cs]e|copying)(\.(md|txt))?$/i.test(f));
  return name === undefined ? undefined : readFileSync(path.join(folder, name), 'utf8').trim();
}

/**
 * The notice of an MIT npm package that ships no licence file: the copyright line of its main file
 * with the MIT terms. Empty when the package gives no such line.
 */
export function mitNoticeFromSource(folder: string): string {
  const file = path.join(folder, 'package.json');
  if (!existsSync(file)) return '';
  const { license, main } = JSON.parse(readFileSync(file, 'utf8')) as {
    license?: string;
    main?: string;
  };
  const entry = path.join(folder, main ?? 'index.js');
  if (license !== 'MIT' || !existsSync(entry)) return '';
  const copyright = /Copyright \(c\)[^\r\n*]+/i.exec(
    readFileSync(entry, 'utf8').slice(0, 2000),
  )?.[0];
  return copyright === undefined ? '' : `${copyright.trim()}\n\n${MIT_TERMS}`;
}

/** The NuGet packages of the analyzer's dependency list, with what their `.nuspec` says. */
export function nugetComponents(deps: Deps, packagesDir: string): Shipped[] {
  return Object.entries(deps.libraries)
    .filter(([, library]) => library.type === 'package')
    .map(([key]) => {
      const [name = '', version = ''] = key.split('/');
      const folder = path.join(packagesDir, name.toLowerCase(), version);
      const file = path.join(folder, `${name.toLowerCase()}.nuspec`);
      const nuspec = existsSync(file) ? readFileSync(file, 'utf8') : '';
      const licence = /<license type="expression">([^<]+)<\/license>/.exec(nuspec)?.[1] ?? '?';
      const copyright = /<copyright>([^<]*)<\/copyright>/.exec(nuspec)?.[1] ?? '';
      const text =
        licenceFile(folder) ?? (licence === 'MIT' ? `${copyright}\n\n${MIT_TERMS}`.trim() : '');
      return {
        name,
        version,
        licence: text === '' ? '?' : licence,
        source: 'nuget' as const,
        text,
      };
    })
    .sort((a, b) => a.name.localeCompare(b.name, 'en'));
}

/** Third-party assemblies in the analyzer folder that no listed package accounts for. */
export function unlisted(
  files: readonly string[],
  deps: Deps,
  listed: readonly Shipped[],
): string[] {
  const covered = new Set(
    Object.values(deps.targets)
      .flatMap((target) => Object.entries(target))
      .filter(([key]) => listed.some((c) => `${c.name}/${c.version}` === key))
      .flatMap(([, library]) => Object.keys(library.runtime ?? {}))
      .map((file) => path.posix.basename(file)),
  );
  return files.filter(
    (f) => f.endsWith('.dll') && !f.startsWith('OutboundLens.Analyzer') && !covered.has(f),
  );
}

export function notices(components: readonly Shipped[]): string {
  return [
    '# Third-party notices',
    '',
    'OutboundLens includes the components below. Each is used under its own licence, reproduced here.',
    '',
    '| component | version | licence | from |',
    '| --- | --- | --- | --- |',
    ...components.map((c) => `| ${c.name} | ${c.version} | ${c.licence} | ${c.source} |`),
    ...components.flatMap((c) => ['', `## ${c.name} ${c.version}`, '', '```text', c.text, '```']),
    '',
  ].join('\n');
}

const ROOT = path.resolve(import.meta.dirname, '..');

/** Everything third-party in the built extension; throws naming what has no licence. */
export function shippedComponents(root: string = ROOT): Shipped[] {
  const dist = path.join(root, 'src', 'extension', 'dist');
  const legalFile = path.join(dist, 'webview', 'main.js.LEGAL.txt');
  const mapFile = path.join(dist, 'webview', 'main.js.map');
  const depsFile = path.join(dist, 'analyzer', 'OutboundLens.Analyzer.deps.json');
  if (!existsSync(mapFile) || !existsSync(depsFile)) throw new Error('Run `npm run build` first.');
  const legal = existsSync(legalFile) ? readFileSync(legalFile, 'utf8') : '';
  // The extension's own bundle is read too, so that a dependency added to it is not missed.
  const sources = [mapFile, path.join(dist, 'extension.js.map')].flatMap((file) =>
    existsSync(file)
      ? (JSON.parse(readFileSync(file, 'utf8')) as { sources: string[] }).sources
      : [],
  );
  const modules = path.join(root, 'node_modules');
  const npm = describeComponents(shippedNames(legal, sources), modules).map((c): Shipped => {
    const folder = path.join(modules, c.name);
    const text = licenceFile(folder) ?? mitNoticeFromSource(folder);
    return { ...c, licence: text === '' ? '?' : c.licence, source: 'npm', text };
  });
  const deps = JSON.parse(readFileSync(depsFile, 'utf8')) as Deps;
  const nuget = nugetComponents(
    deps,
    process.env['NUGET_PACKAGES'] ?? path.join(homedir(), '.nuget', 'packages'),
  );
  const all = [...npm, ...nuget];
  const unknown = all.filter((c) => c.licence === '?' || c.version === '?');
  const stray = unlisted(readdirSync(path.join(dist, 'analyzer')), deps, nuget);
  const problems = [
    ...unknown.map((c) => `No licence, version or licence text for ${c.name}`),
    ...stray.map((f) => `No package accounts for the shipped assembly ${f}`),
  ];
  if (problems.length > 0) throw new Error(problems.join('\n'));
  return all;
}

function main(): void {
  try {
    console.log(table(shippedComponents()));
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error));
    process.exitCode = 1;
  }
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) main();
