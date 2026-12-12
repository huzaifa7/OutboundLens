/**
 * `npm run package:verify` (FR-030, contracts/developer-commands.md): checks the VSIX in artifacts/
 * contains the bundled extension, the Webview assets, the published analyzer and the licence, and
 * nothing that must not ship (sources, tests, fixtures, node_modules, TypeScript or source maps), and
 * that the panel folder holds only `main.js`, `main.css` and `main.js.LEGAL.txt`.
 *
 * Exit codes: 0 valid, 1 content problems, 2 no (or more than one) VSIX to check.
 */
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { isMain } from './lib/is-main.ts';

const EOCD_SIGNATURE = 0x06054b50;
const CENTRAL_SIGNATURE = 0x02014b50;

/** Entry names from a zip's central directory (no decompression needed). */
export function listZipEntries(zip: Buffer): string[] {
  const earliest = Math.max(0, zip.length - 22 - 0xffff);
  let eocd = -1;
  for (let i = zip.length - 22; i >= earliest; i--) {
    if (zip.readUInt32LE(i) === EOCD_SIGNATURE) {
      eocd = i;
      break;
    }
  }
  if (eocd < 0) throw new Error('Not a zip archive: end of central directory not found');
  const count = zip.readUInt16LE(eocd + 10);
  let offset = zip.readUInt32LE(eocd + 16);
  if (count === 0xffff || offset === 0xffffffff)
    throw new Error('ZIP64 archives are not supported');

  const names: string[] = [];
  for (let n = 0; n < count; n++) {
    if (offset + 46 > zip.length || zip.readUInt32LE(offset) !== CENTRAL_SIGNATURE) {
      throw new Error('Corrupt zip archive: bad central directory entry');
    }
    const nameLength = zip.readUInt16LE(offset + 28);
    const extraLength = zip.readUInt16LE(offset + 30);
    const commentLength = zip.readUInt16LE(offset + 32);
    names.push(zip.toString('utf8', offset + 46, offset + 46 + nameLength));
    offset += 46 + nameLength + extraLength + commentLength;
  }
  return names;
}

const REQUIRED: { label: string; test: (entry: string) => boolean }[] = [
  { label: 'extension/dist/extension.js', test: (e) => e === 'extension/dist/extension.js' },
  { label: 'extension/dist/webview/*', test: (e) => e.startsWith('extension/dist/webview/') },
  {
    label: 'extension/dist/analyzer/OutboundLens.Analyzer.dll',
    test: (e) => e === 'extension/dist/analyzer/OutboundLens.Analyzer.dll',
  },
  { label: 'extension/LICENSE', test: (e) => /^extension\/LICENSE(\.(txt|md))?$/i.test(e) },
];

/** The only files the panel's own folder may hold (Feature 9, FR-003: nothing else is served). */
const PANEL_FOLDER = 'extension/dist/webview/';
const PANEL_FILES = new Set(['main.js', 'main.css', 'main.js.LEGAL.txt']);

const FORBIDDEN_SEGMENTS = new Set(['src', 'tests', 'fixtures', 'node_modules']);

function isForbidden(entry: string): boolean {
  const segments = entry.split('/');
  return (
    segments.some((s) => FORBIDDEN_SEGMENTS.has(s)) ||
    entry.endsWith('.ts') ||
    entry.endsWith('.map')
  );
}

/** Problems with a VSIX's entries; empty when it is valid. */
export function verifyVsixEntries(entries: readonly string[]): string[] {
  const problems: string[] = [];
  for (const rule of REQUIRED) {
    if (!entries.some(rule.test)) problems.push(`missing: ${rule.label}`);
  }
  for (const entry of entries) {
    if (isForbidden(entry)) problems.push(`forbidden: ${entry}`);
    else if (entry.startsWith(PANEL_FOLDER) && !PANEL_FILES.has(entry.slice(PANEL_FOLDER.length))) {
      problems.push(`forbidden: ${entry} (the panel folder holds only the built panel files)`);
    }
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
  const entries = listZipEntries(readFileSync(join(artifactsDir, vsix)));
  const problems = verifyVsixEntries(entries);
  for (const problem of problems) print(`FAIL ${problem}`);
  print(
    problems.length === 0
      ? `PASS ${vsix}: ${String(entries.length)} entries, required content present, nothing forbidden`
      : `FAIL ${vsix}: ${String(problems.length)} problem(s)`,
  );
  return problems.length === 0 ? 0 : 1;
}

if (isMain(import.meta.url)) {
  process.exitCode = main(join(import.meta.dirname, '..', 'artifacts'), (line) => {
    console.log(line);
  });
}
