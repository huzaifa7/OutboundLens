/**
 * Says whether a changed file is one the scan would read, by the same rules the analyzer uses
 * (research R3). Pure: it looks at a path relative to its workspace folder and nothing else, so no
 * path is kept or logged. The two lists below are checked against the analyzer's source by a test.
 */

/** Folders the analyzer never enters (WorkspaceWalker.cs). Matched without regard to case. */
export const EXCLUDED_DIRECTORIES: readonly string[] = [
  'bin',
  'obj',
  'publish',
  'artifacts',
  'TestResults',
  'node_modules',
  'packages',
  'vendor',
  '.git',
  '.vs',
  '.vscode',
  '.idea',
];

/** File name endings the analyzer treats as generated source (SourceSelection.cs). */
export const GENERATED_SUFFIXES: readonly string[] = [
  '.g.cs',
  '.g.i.cs',
  '.generated.cs',
  '.designer.cs',
];

/**
 * What a file system watcher is asked to report: the kinds of file the scan reads by name. Wider than
 * the exact rules (`web*.config` also names `webfoo.config`), so events still go through the filter.
 */
export const WATCH_PATTERN =
  '**/{appsettings*.json,web*.config,app*.config,*.cs,*.csproj,*.fsproj,*.vbproj,Directory.Build.props}';

const excluded = new Set(EXCLUDED_DIRECTORIES.map((name) => name.toLowerCase()));
const SETTINGS_FILE = /^appsettings(\..+)?\.json$/;
const NAMED_CONFIG_FILE = /^(web|app)(\..+)?\.config$/;
const PROJECT_OR_SOURCE = ['.cs', '.csproj', '.fsproj', '.vbproj'];

/** Whether a path inside a workspace folder is in, or is, a folder the scan never enters. */
export function isUnderExcludedDirectory(relativePath: string): boolean {
  return relativePath
    .replaceAll('\\', '/')
    .split('/')
    .some((segment) => excluded.has(segment.toLowerCase()));
}

/** Whether a change to this file, given as a path inside its workspace folder, could alter a scan. */
export function isRelevantChange(relativePath: string): boolean {
  const segments = relativePath.replaceAll('\\', '/').split('/').filter(Boolean);
  const name = segments.pop()?.toLowerCase();
  if (name === undefined) return false;
  if (isUnderExcludedDirectory(segments.join('/'))) return false;
  if (GENERATED_SUFFIXES.some((suffix) => name.endsWith(suffix))) return false;
  // The configuration walker skips these anywhere in a name, not only at the end.
  if (name.includes('.g.') || name.includes('.generated.')) return false;
  return (
    SETTINGS_FILE.test(name) ||
    NAMED_CONFIG_FILE.test(name) ||
    name === 'directory.build.props' ||
    PROJECT_OR_SOURCE.some((ending) => name.endsWith(ending))
  );
}

/**
 * The part of `path` inside `folder`, with forward slashes, or undefined when it is not inside.
 * Judging only this part keeps a folder that sits under the developer's own `vendor` or `bin` from
 * hiding every change in it.
 */
export function relativeTo(folder: string, path: string): string | undefined {
  const root = folder.replaceAll('\\', '/').replace(/\/+$/, '');
  const full = path.replaceAll('\\', '/');
  if (full.length <= root.length + 1) return undefined;
  if (full.slice(0, root.length).toLowerCase() !== root.toLowerCase()) return undefined;
  if (full[root.length] !== '/') return undefined;
  return full.slice(root.length + 1);
}
