/**
 * `npm run release:reproduce -- <folderA> <folderB>` (Feature 10, spec FR-005, SC-003): the packages
 * built in two checkouts must have the same entries with the same bytes and dates, be byte-identical,
 * and give the same manifest. Names the first difference.
 *
 * Exit codes: 0 identical, 1 different, 2 an input is missing.
 */
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { isMain } from './lib/is-main.ts';
import { describeZip } from './lib/zip-entries.ts';
import { onlyPackage } from './release-manifest.ts';

export interface Build {
  vsix: Buffer;
  manifest?: string;
}

/** The first way two builds differ, or undefined when they are the same. */
export function compareBuilds(a: Build, b: Build): string | undefined {
  if (!a.vsix.equals(b.vsix)) {
    const first = describeZip(a.vsix);
    const second = new Map(describeZip(b.vsix).map((entry) => [entry.name, entry]));
    for (const entry of first) {
      const other = second.get(entry.name);
      if (!other) return `${entry.name} is only in the first package`;
      if (other.sha256 !== entry.sha256) return `${entry.name} has different content`;
      if (other.time !== entry.time) return `${entry.name} has a different date`;
    }
    const extra = [...second.keys()].find((name) => !first.some((e) => e.name === name));
    if (extra !== undefined) return `${extra} is only in the second package`;
    const order = [...second.keys()];
    const moved = first.find((entry, index) => order[index] !== entry.name);
    if (moved) return `the entries are in a different order, from ${moved.name}`;
    return 'the entries match but the package files do not have the same bytes';
  }
  if (a.manifest !== b.manifest) return 'the manifest differs';
  return undefined;
}

export function main(
  argv: readonly string[],
  read: (folder: string) => Build,
  print: (line: string) => void,
): number {
  const [first, second] = argv;
  if (argv.length !== 2 || first === undefined || second === undefined) {
    print('Usage: release:reproduce -- <folderA> <folderB>');
    return 2;
  }
  let builds: [Build, Build];
  try {
    builds = [read(first), read(second)];
  } catch (error) {
    print(error instanceof Error ? error.message : String(error));
    return 2;
  }
  const difference = compareBuilds(...builds);
  print(difference === undefined ? 'identical' : `DIFFERENT: ${difference}`);
  return difference === undefined ? 0 : 1;
}

/** A checkout's `artifacts` folder, or the folder itself when it holds the package. */
function readBuild(folder: string): Build {
  const artifacts = path.join(folder, 'artifacts');
  const at = existsSync(artifacts) ? artifacts : folder;
  const manifest = readdirSync(at).find((f) => f.endsWith('.manifest.json'));
  return {
    vsix: onlyPackage(at),
    ...(manifest && { manifest: readFileSync(path.join(at, manifest), 'utf8') }),
  };
}

if (isMain(import.meta.url)) {
  process.exitCode = main(process.argv.slice(2), readBuild, (line) => {
    console.log(line);
  });
}
