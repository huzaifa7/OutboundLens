/**
 * `npm run release:check` (Feature 10, contracts/release-commands.md): the release's records agree
 * with each other and with the product.
 *
 * Exit codes: 0 all consistent, 1 a mismatch (naming the file and both values), 2 an input is missing.
 */
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { isMain } from './lib/is-main.ts';
import { checkIssueForms } from './lib/issue-forms.ts';
import { checkListing } from './lib/listing.ts';
import { checkMedia } from './lib/media.ts';
import {
  CHECKLIST_FILE,
  checkChangelog,
  checkChecklist,
  checkKnownIssues,
  checkNextRelease,
  checkRegister,
  KNOWN_ISSUES_FILE,
  NEXT_RELEASE_FILE,
  REGISTER_FILE,
} from './lib/release-documents.ts';
import { readZipEntry } from './lib/zip-entries.ts';

export interface PackageInfo {
  version: string;
  preview?: boolean;
}

export interface VersionSources {
  /** src/extension/package.json: the version's one source. */
  extension: PackageInfo;
  root: string;
  changelog: string;
  checklist: string;
  knownIssues?: string;
  listing?: string;
  /** The package information inside the built VSIX. */
  packaged?: PackageInfo;
  /** The version in the release manifest. */
  manifest?: string;
}

/** Every place that states another version, and the first-releases rule (spec FR-004, FR-007). */
export function checkVersion(sources: VersionSources): string[] {
  const { version, preview } = sources.extension;
  const problems: string[] = [];
  const compare = (file: string, found: string | undefined): void => {
    if (found !== version)
      problems.push(
        `${file} says ${found ?? 'no version'}, src/extension/package.json says ${version}`,
      );
  };
  const line = (text: string, pattern: RegExp): string | undefined => pattern.exec(text)?.[1];
  compare('package.json', sources.root);
  compare('CHANGELOG.md', line(sources.changelog, /^## \[([^\]]+)\]/m));
  compare('docs/release/release-checklist.md', line(sources.checklist, /^Version:\s*(\S+)/m));
  if (sources.knownIssues !== undefined)
    compare('docs/known-issues.md', line(sources.knownIssues, /^Version:\s*(\S+)/m));
  if (sources.listing !== undefined)
    compare('src/extension/README.md', line(sources.listing, /\bVersion (\d+\.\d+\.\d+)\b/));
  if (sources.packaged) compare('the package in artifacts/', sources.packaged.version);
  if (sources.manifest !== undefined) compare('the release manifest', sources.manifest);

  if (!/^0\./.test(version))
    problems.push(`Version ${version} is 1.0 or later: every release so far must be below 1.0`);
  if (preview !== true)
    problems.push(
      'src/extension/package.json must set "preview": true while releases are previews',
    );
  return problems;
}

const ROOT = path.resolve(import.meta.dirname, '..');

const read = (file: string): string => readFileSync(path.join(ROOT, file), 'utf8');
const optional = (file: string): string | undefined =>
  existsSync(path.join(ROOT, file)) ? read(file) : undefined;

export function readVersionSources(): VersionSources {
  const extension = JSON.parse(read('src/extension/package.json')) as PackageInfo;
  const artifacts = path.join(ROOT, 'artifacts');
  const built = existsSync(artifacts) ? readdirSync(artifacts) : [];
  const vsix = built.find((f) => f.endsWith('.vsix'));
  const manifest = built.find((f) => f.endsWith('.manifest.json'));
  const knownIssues = optional('docs/known-issues.md');
  const listing = optional('src/extension/README.md');
  return {
    extension,
    root: (JSON.parse(read('package.json')) as PackageInfo).version,
    changelog: read('CHANGELOG.md'),
    checklist: read('docs/release/release-checklist.md'),
    ...(knownIssues !== undefined && { knownIssues }),
    ...(listing !== undefined && { listing }),
    ...(vsix !== undefined && {
      packaged: JSON.parse(
        readZipEntry(readFileSync(path.join(artifacts, vsix)), 'extension/package.json').toString(
          'utf8',
        ),
      ) as PackageInfo,
    }),
    ...(manifest !== undefined && {
      manifest: (JSON.parse(readFileSync(path.join(artifacts, manifest), 'utf8')) as PackageInfo)
        .version,
    }),
  };
}

/** Each check's name with what it found wrong. Throws when a file it reads is missing. */
function runChecks(): [string, string[]][] {
  const sources = readVersionSources();
  return [
    [`version ${sources.extension.version}`, checkVersion(sources)],
    ['the pictures match the sample and the panel', checkMedia(ROOT)],
    ['the listing page', checkListing(ROOT, read('src/extension/README.md'))],
    ['the changelog', checkChangelog(sources.changelog, new Date().toISOString().slice(0, 10))],
    ['the release checklist', checkChecklist(ROOT, read(CHECKLIST_FILE))],
    ['the known issues', checkKnownIssues(ROOT, read(KNOWN_ISSUES_FILE))],
    ['the open-items register', checkRegister(ROOT, read(REGISTER_FILE), read(KNOWN_ISSUES_FILE))],
    ['the next-release list', checkNextRelease(ROOT, read(NEXT_RELEASE_FILE))],
    ['the issue forms', checkIssueForms(ROOT)],
  ];
}

export function main(print: (line: string) => void): number {
  let results: [string, string[]][];
  try {
    results = runChecks();
  } catch (error) {
    print(`A file the check reads is missing: ${error instanceof Error ? error.message : ''}`);
    return 2;
  }
  for (const [name, problems] of results) {
    if (problems.length === 0) print(`PASS ${name}`);
    for (const problem of problems) print(`FAIL ${problem}`);
  }
  return results.every(([, problems]) => problems.length === 0) ? 0 : 1;
}

if (isMain(import.meta.url)) {
  process.exitCode = main((line) => {
    console.log(line);
  });
}
