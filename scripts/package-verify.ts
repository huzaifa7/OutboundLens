/**
 * `npm run package:verify` (FR-030, contracts/developer-commands.md; Feature 10, spec FR-003): the
 * VSIX in artifacts/ holds what the product needs and nothing else (the allowed list below), no
 * debugging symbols, no trace of the machine that built it, stays under the size limit, and carries
 * the version and Preview marker of the source.
 *
 * Exit codes: 0 valid, 1 content problems, 2 no (or more than one) VSIX to check.
 */
import { readdirSync, readFileSync } from 'node:fs';
import { userInfo } from 'node:os';
import { join } from 'node:path';
import { isMain } from './lib/is-main.ts';
import { findPathLeaks, leakContext, type LeakContext } from './lib/path-leak.ts';
import { readZipEntry, zipDirectory } from './lib/zip-entries.ts';

/** Entry names from a zip's central directory (no decompression needed). */
export function listZipEntries(zip: Buffer): string[] {
  return zipDirectory(zip).map((entry) => entry.name);
}

const REQUIRED: { label: string; test: (entry: string) => boolean }[] = [
  { label: 'extension/dist/extension.js', test: (e) => e === 'extension/dist/extension.js' },
  { label: 'extension/dist/webview/*', test: (e) => e.startsWith('extension/dist/webview/') },
  {
    label: 'extension/dist/analyzer/OutboundLens.Analyzer.dll',
    test: (e) => e === 'extension/dist/analyzer/OutboundLens.Analyzer.dll',
  },
  { label: 'extension/LICENSE', test: (e) => /^extension\/LICENSE(\.(txt|md))?$/i.test(e) },
  // The packaging tool writes these two names in lower case.
  { label: 'extension/changelog.md', test: (e) => /^extension\/changelog\.md$/i.test(e) },
  {
    label: 'extension/THIRD-PARTY-NOTICES.md',
    test: (e) => /^extension\/third-party-notices\.md$/i.test(e),
  },
  { label: 'extension/media/icon.png', test: (e) => e === 'extension/media/icon.png' },
];

/** The only files the panel's own folder may hold (Feature 9, FR-003: nothing else is served). */
const PANEL_FOLDER = 'extension/dist/webview/';
const PANEL_FILES = new Set(['main.js', 'main.css', 'main.js.LEGAL.txt']);

/** Everything a package may hold (Feature 10, spec FR-003): anything else fails. */
export const ALLOWED_ENTRIES: readonly RegExp[] = [
  /^\[Content_Types\]\.xml$/,
  /^extension\.vsixmanifest$/,
  /^extension\/package\.json$/,
  /^extension\/(readme|changelog|third-party-notices)\.md$/i,
  /^extension\/LICENSE(\.(txt|md))?$/i,
  /^extension\/media\/icon\.png$/,
  /^extension\/dist\/extension\.js$/,
  /^extension\/dist\/webview\/(main\.js|main\.css|main\.js\.LEGAL\.txt)$/,
  /^extension\/dist\/analyzer\/[^/]+\.(dll|json)$/,
];

/** The largest package that may be released: 15 MB. */
export const MAX_PACKAGE_BYTES = 15 * 1024 * 1024;

/**
 * Entries that may carry text the machine-path scan matches, each with the reason. Never widened by
 * relaxing the scan.
 */
export const PATH_EXEMPTIONS: Readonly<Record<string, string>> = {};

const FORBIDDEN_SEGMENTS = new Set(['src', 'tests', 'fixtures', 'node_modules']);

function isForbidden(entry: string): boolean {
  const segments = entry.split('/');
  return (
    segments.some((s) => FORBIDDEN_SEGMENTS.has(s)) ||
    entry.endsWith('.ts') ||
    entry.endsWith('.map') ||
    entry.endsWith('.pdb')
  );
}

/** Problems with a VSIX's entry names; empty when they are valid. */
export function verifyVsixEntries(entries: readonly string[]): string[] {
  const problems: string[] = [];
  for (const rule of REQUIRED) {
    if (!entries.some(rule.test)) problems.push(`missing: ${rule.label}`);
  }
  for (const entry of entries) {
    if (isForbidden(entry)) problems.push(`forbidden: ${entry}`);
    else if (entry.startsWith(PANEL_FOLDER) && !PANEL_FILES.has(entry.slice(PANEL_FOLDER.length))) {
      problems.push(`forbidden: ${entry} (the panel folder holds only the built panel files)`);
    } else if (!ALLOWED_ENTRIES.some((allowed) => allowed.test(entry))) {
      problems.push(`forbidden: ${entry} (not on the allowed list)`);
    }
  }
  return problems;
}

export interface Expected {
  /** The version the source says. */
  version: string;
  leaks: LeakContext;
  exempt?: Readonly<Record<string, string>>;
  maxBytes?: number;
}

/** Problems with a whole VSIX: names, size, content and the manifest inside it. */
export function verifyVsix(vsix: Buffer, expected: Expected): string[] {
  const entries = listZipEntries(vsix);
  const problems = verifyVsixEntries(entries);
  const limit = expected.maxBytes ?? MAX_PACKAGE_BYTES;
  if (vsix.length > limit)
    problems.push(`the package is ${String(vsix.length)} bytes, larger than ${String(limit)}`);
  const exempt = expected.exempt ?? PATH_EXEMPTIONS;
  for (const entry of entries) {
    if (entry in exempt) continue;
    for (const leak of findPathLeaks(readZipEntry(vsix, entry), expected.leaks))
      problems.push(`machine path: ${entry} holds ${leak}`);
  }
  if (entries.includes('extension/package.json')) {
    const manifest = JSON.parse(readZipEntry(vsix, 'extension/package.json').toString('utf8')) as {
      version?: string;
      preview?: boolean;
    };
    if (manifest.version !== expected.version)
      problems.push(
        `extension/package.json says version ${String(manifest.version)}, the source says ${expected.version}`,
      );
    if (manifest.preview !== true) problems.push('extension/package.json has no preview marker');
  }
  return problems;
}

export function main(artifactsDir: string, print: (line: string) => void): number {
  let vsixFiles: string[];
  try {
    vsixFiles = readdirSync(artifactsDir).filter((f) => f.endsWith('.vsix'));
  } catch {
    vsixFiles = [];
  }
  const [vsix] = vsixFiles;
  if (vsix === undefined || vsixFiles.length > 1) {
    print(
      vsix === undefined
        ? `No VSIX in ${artifactsDir}. Run npm run build and npm run package first.`
        : `Expected one VSIX in ${artifactsDir}, found ${String(vsixFiles.length)}: ${vsixFiles.join(', ')}`,
    );
    return 2;
  }
  const root = join(import.meta.dirname, '..');
  const { version } = JSON.parse(
    readFileSync(join(root, 'src', 'extension', 'package.json'), 'utf8'),
  ) as { version: string };
  const content = readFileSync(join(artifactsDir, vsix));
  const entries = listZipEntries(content);
  const problems = verifyVsix(content, { version, leaks: leakContext(userInfo().username, root) });
  for (const problem of problems) print(`FAIL ${problem}`);
  print(
    problems.length === 0
      ? `PASS ${vsix}: ${String(entries.length)} entries, ${String(content.length)} bytes, nothing forbidden, no machine path`
      : `FAIL ${vsix}: ${String(problems.length)} problem(s)`,
  );
  return problems.length === 0 ? 0 : 1;
}

if (isMain(import.meta.url)) {
  process.exitCode = main(join(import.meta.dirname, '..', 'artifacts'), (line) => {
    console.log(line);
  });
}
