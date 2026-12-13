/**
 * `npm run release:install` (Feature 10, spec FR-008 to FR-011): installs the built package into a
 * throwaway profile with the editor's own command line and uses it there. The steps that drive the
 * editor are in `clean-install-checks.ts`.
 *
 *   npm run release:install -- --vsix <path> [--version minimum|current|<n>] [--theme <name>]
 *                              [--no-network]
 *
 * Exit codes: 0 all passed, 1 a check failed, 2 the editor or package is missing.
 */
import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { parseArgs } from './lib/args.ts';
import { isMain } from './lib/is-main.ts';
import type { ProcessInfo } from './lib/processes.ts';

/** The oldest editor the package says it supports (src/extension/package.json `engines`). */
export const MINIMUM_VERSION = '1.149.1';

export interface Options {
  vsix: string;
  version: string;
  theme: string;
  noNetwork: boolean;
}

export function parseOptions(
  argv: readonly string[],
): { ok: true; options: Options } | { ok: false; error: string } {
  const parsed = parseArgs(argv, {
    values: ['--vsix', '--version', '--theme'],
    flags: ['--no-network'],
  });
  if (!parsed.ok) return parsed;
  const vsix = parsed.values['--vsix'];
  if (vsix === undefined) return { ok: false, error: '--vsix <path> is needed' };
  return {
    ok: true,
    options: {
      vsix,
      version: parsed.values['--version'] ?? 'current',
      theme: parsed.values['--theme'] ?? 'Default Dark Modern',
      noNetwork: parsed.flags.has('--no-network'),
    },
  };
}

export function editorVersion(version: string): string {
  if (version === 'minimum') return MINIMUM_VERSION;
  return version === 'current' ? 'stable' : version;
}

export interface EditorBuild {
  exe: string;
  /** The editor's command-line script, run by the executable itself. */
  cli: string;
  version: string;
}

export interface Folders {
  extensions: string;
  userData: string;
}

/** The variables that give the editor a home folder of its own. */
export function homeEnvironment(home: string): Record<string, string> {
  return { HOME: home, USERPROFILE: home, APPDATA: path.join(home, 'AppData', 'Roaming') };
}

export function extensionCommand(
  editor: EditorBuild,
  action: readonly string[],
  folders: Folders,
): { command: string; args: string[]; env: Record<string, string> } {
  return {
    command: editor.exe,
    args: [
      editor.cli,
      `--extensions-dir=${folders.extensions}`,
      `--user-data-dir=${folders.userData}`,
      ...action,
    ],
    env: { ELECTRON_RUN_AS_NODE: '1' },
  };
}

/** Processes that still run something from `root`. */
export function leftoverProcesses(
  processes: readonly ProcessInfo[],
  root: string,
  self: number,
): ProcessInfo[] {
  const marker = root.toLowerCase();
  return processes.filter((p) => p.pid !== self && p.command.toLowerCase().includes(marker));
}

/** Paths that are not the same in both listings of a folder (path to checksum). */
export function changedFiles(
  before: ReadonlyMap<string, string>,
  after: ReadonlyMap<string, string>,
): string[] {
  return [...new Set([...before.keys(), ...after.keys()])]
    .filter((name) => before.get(name) !== after.get(name))
    .sort();
}

export interface Step {
  name: string;
  ok: boolean;
  detail?: string;
}

export interface CheckContext {
  options: Options;
  editor: EditorBuild;
  /** A throwaway folder that holds the profile and the extensions; removed afterwards. */
  root: string;
  folders: Folders;
  /** Installs the package; rejects with the editor's words when it cannot. */
  install(): Promise<void>;
  uninstall(): Promise<void>;
  /** The identifiers of the installed extensions. */
  installed(): string;
}

export interface InstallDeps {
  platform: NodeJS.Platform;
  /** Whether this process already runs without a network. */
  isolated: boolean;
  /** Runs the check again with these arguments, without a network; its exit code. */
  isolate(argv: readonly string[]): number;
  exists(path: string): boolean;
  findEditor(version: string): Promise<EditorBuild>;
  run(
    command: string,
    args: string[],
    env: Record<string, string>,
  ): { status: number | null; output: string };
  check(context: CheckContext): Promise<Step[]>;
}

const reason = (error: unknown): string => (error instanceof Error ? error.message : String(error));

export async function main(
  argv: readonly string[],
  deps: InstallDeps,
  print: (line: string) => void,
): Promise<number> {
  const parsed = parseOptions(argv);
  if (!parsed.ok) {
    print(parsed.error);
    return 2;
  }
  const { options } = parsed;
  if (!deps.exists(options.vsix)) {
    print(`No package at ${options.vsix}. Run npm run package first.`);
    return 2;
  }
  if (options.noNetwork && deps.platform !== 'linux') {
    print('--no-network needs Linux (an empty network namespace).');
    return 2;
  }
  let editor: EditorBuild;
  try {
    editor = await deps.findEditor(editorVersion(options.version));
  } catch (error) {
    print(`No editor ${options.version}: ${reason(error)}`);
    return 2;
  }

  // The editor may have had to be downloaded, so the network is left behind only now.
  if (options.noNetwork && !deps.isolated) {
    const { vsix, theme } = options;
    return deps.isolate([
      '--vsix',
      vsix,
      '--version',
      editor.version,
      '--theme',
      theme,
      '--no-network',
    ]);
  }

  const root = mkdtempSync(path.join(tmpdir(), 'ol-install-'));
  const folders: Folders = {
    extensions: path.join(root, 'extensions'),
    userData: path.join(root, 'data'),
  };
  const editorCli = (action: readonly string[]): string => {
    const { command, args, env } = extensionCommand(editor, action, folders);
    const result = deps.run(command, args, { ...env, ...homeEnvironment(path.join(root, 'home')) });
    if (result.status !== 0)
      throw new Error(result.output.trim() || `exit ${String(result.status)}`);
    return result.output;
  };
  // The executor form turns a failed command into a rejection.
  const cli = (action: readonly string[]): Promise<void> =>
    new Promise((resolve) => {
      editorCli(action);
      resolve();
    });
  print(`VS Code ${editor.version}, ${deps.platform}, ${options.theme}, ${options.vsix}`);
  try {
    const steps = await deps.check({
      options,
      editor,
      root,
      folders,
      install: () => cli(['--install-extension', path.resolve(options.vsix), '--force']),
      uninstall: () => cli(['--uninstall-extension', 'outboundlens.outboundlens']),
      installed: () => editorCli(['--list-extensions']),
    });
    for (const step of steps) {
      print(`${step.ok ? 'PASS' : 'FAIL'} ${step.name}${step.detail ? `: ${step.detail}` : ''}`);
    }
    return steps.every((step) => step.ok) ? 0 : 1;
  } catch (error) {
    print(`FAIL ${reason(error)}`);
    return 1;
  } finally {
    rmSync(root, { recursive: true, force: true, maxRetries: 8 });
  }
}

/** Set for the run that has been started without a network. */
const ISOLATED = 'OUTBOUNDLENS_ISOLATED';

async function realDeps(): Promise<InstallDeps> {
  const { downloadAndUnzipVSCode } = await import('@vscode/test-electron');
  const { appFolder, versionOf } = await import('./editor-pass.ts');
  const { runChecks } = await import('./clean-install-checks.ts');
  return {
    platform: process.platform,
    isolated: process.env[ISOLATED] === '1',
    // A new network namespace holds only a loopback device, which the editor's debugging needs up.
    isolate: (argv) => {
      const script = 'ip link set lo up && exec "$@"';
      const result = spawnSync(
        'unshare',
        ['-rn', 'sh', '-c', script, 'sh', process.execPath, import.meta.filename, ...argv],
        { stdio: 'inherit', env: { ...process.env, [ISOLATED]: '1' } },
      );
      if (result.error) console.log(`No network namespace: ${result.error.message}`);
      return result.status ?? 2;
    },
    exists: existsSync,
    findEditor: async (version) => {
      const exe = await downloadAndUnzipVSCode({
        version,
        cachePath: path.join(import.meta.dirname, '..', '.vscode-test'),
      });
      return { exe, cli: path.join(appFolder(exe), 'out', 'cli.js'), version: versionOf(exe) };
    },
    run: (command, args, env) => {
      const result = spawnSync(command, args, {
        encoding: 'utf8',
        env: { ...process.env, ...env },
      });
      return { status: result.status, output: `${result.stdout}${result.stderr}` };
    },
    check: runChecks,
  };
}

if (isMain(import.meta.url)) {
  // Not a top-level await: the checks import this module, which must have finished loading first.
  void realDeps()
    .then((deps) =>
      main(process.argv.slice(2), deps, (line) => {
        console.log(line);
      }),
    )
    .then((code) => {
      process.exitCode = code;
    });
}
