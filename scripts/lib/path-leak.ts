/**
 * Finds traces of the machine that built a file: a drive-letter or home-folder path, the build
 * user's name, the checkout folder (Feature 10, spec FR-003, contracts/release-manifest.md).
 */

export interface LeakContext {
  readonly userNames: readonly string[];
  readonly folders: readonly string[];
}

/** Account names that every build machine of a kind shares, and that are ordinary words. */
const GENERIC_NAMES = new Set([
  'admin',
  'administrator',
  'build',
  'root',
  'runner',
  'runneradmin',
  'user',
]);

// A drive is a single letter, so `Note:\n` is not one; a path has a name of two or more characters
// after the separator, so `a:\n` is not one either.
const DRIVE_PATH = /(?<![A-Za-z0-9])[A-Za-z]:\\{1,2}[A-Za-z0-9_.$~-]{2,}/;
const HOME_PATH = /\/(?:home|Users)\/[A-Za-z0-9_.-]+/;

export function leakContext(userName: string, checkout: string): LeakContext {
  return { userNames: [userName], folders: [checkout] };
}

const escaped = (text: string): string => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** What was found, described; empty when the bytes carry nothing of the machine. */
export function findPathLeaks(bytes: Buffer, context: LeakContext): string[] {
  // .NET assemblies store their strings as UTF-16, which may start on either byte.
  const readings = [
    bytes.toString('latin1'),
    bytes.toString('utf16le'),
    bytes.subarray(1).toString('utf16le'),
  ];
  const patterns: [string, RegExp][] = [
    ['a drive-letter path', DRIVE_PATH],
    ['a home-folder path', HOME_PATH],
  ];
  for (const name of context.userNames.filter((n) => n.length >= 3)) {
    const inPath = GENERIC_NAMES.has(name.toLowerCase());
    patterns.push([
      `the build user's name`,
      new RegExp(
        inPath
          ? `[\\\\/]${escaped(name)}[\\\\/]`
          : `(?<![A-Za-z0-9])${escaped(name)}(?![A-Za-z0-9])`,
        'i',
      ),
    ]);
  }
  for (const folder of context.folders.filter((f) => f.length >= 4)) {
    const anySeparator = folder
      .split(/[\\/]+/)
      .map(escaped)
      .join('[\\\\/]+');
    patterns.push(['the checkout folder', new RegExp(anySeparator, 'i')]);
  }

  const found = new Set<string>();
  for (const text of readings) {
    for (const [label, pattern] of patterns) {
      const match = pattern.exec(text);
      if (match) found.add(`${label} (${match[0].slice(0, 80)})`);
    }
  }
  return [...found];
}
