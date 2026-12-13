import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  changedFiles,
  editorVersion,
  extensionCommand,
  homeEnvironment,
  leftoverProcesses,
  main,
  parseOptions,
  type InstallDeps,
  type Step,
} from '../../scripts/clean-install.ts';
import { EDITOR_ARGS } from '../../scripts/clean-install-checks.ts';
import { editorArguments } from '../../scripts/editor-pass.ts';

/** The clean-install check (Feature 10, spec FR-008, FR-009, FR-011; contracts/release-commands.md). */

const VSIX = 'artifacts/outboundlens-0.1.0.vsix';
const EDITOR = {
  exe: '/vscode/Code.exe',
  cli: '/vscode/resources/app/out/cli.js',
  version: '1.149.1',
};

interface Fake {
  deps: InstallDeps;
  commands: string[][];
  lines: string[];
  print: (line: string) => void;
}

function fake(
  overrides: Partial<InstallDeps> = {},
  steps: Step[] = [{ name: 'scan', ok: true }],
): Fake {
  const commands: string[][] = [];
  const lines: string[] = [];
  return {
    commands,
    lines,
    print: (line) => lines.push(line),
    deps: {
      platform: 'win32',
      isolated: false,
      isolate: () => 0,
      exists: () => true,
      findEditor: () => Promise.resolve(EDITOR),
      run: (command, args) => {
        commands.push([command, ...args]);
        return { status: 0, output: '' };
      },
      check: async (context) => {
        await context.install();
        return steps;
      },
      ...overrides,
    },
  };
}

describe('the arguments', () => {
  it('needs the package and has defaults for the rest', () => {
    expect(parseOptions(['--vsix', VSIX])).toEqual({
      ok: true,
      options: { vsix: VSIX, version: 'current', theme: 'Default Dark Modern', noNetwork: false },
    });
    expect(parseOptions([])).toMatchObject({ ok: false });
  });

  it('takes the editor, the theme and the no-network run', () => {
    expect(
      parseOptions([
        '--vsix',
        VSIX,
        '--version',
        'minimum',
        '--theme',
        'Default Light Modern',
        '--no-network',
      ]),
    ).toEqual({
      ok: true,
      options: { vsix: VSIX, version: 'minimum', theme: 'Default Light Modern', noNetwork: true },
    });
  });

  it('refuses anything else', () => {
    expect(parseOptions(['--vsix', VSIX, '--fast'])).toMatchObject({ ok: false });
  });

  it('names the editor builds', () => {
    expect(editorVersion('minimum')).toBe('1.149.1');
    expect(editorVersion('current')).toBe('stable');
    expect(editorVersion('1.150.0')).toBe('1.150.0');
  });
});

describe("the editor's own command line", () => {
  const folders = { extensions: path.join('tmp', 'x'), userData: path.join('tmp', 'u') };

  it('installs into the throwaway folders, replacing what is there', () => {
    const { command, args, env } = extensionCommand(
      EDITOR,
      ['--install-extension', VSIX, '--force'],
      folders,
    );
    expect(command).toBe(EDITOR.exe);
    expect(args).toEqual([
      EDITOR.cli,
      `--extensions-dir=${folders.extensions}`,
      `--user-data-dir=${folders.userData}`,
      '--install-extension',
      VSIX,
      '--force',
    ]);
    expect(env['ELECTRON_RUN_AS_NODE']).toBe('1');
  });
});

describe('the home folder', () => {
  // VS Code keeps trust decisions under the home folder, outside the profile: a throwaway one keeps
  // the choices made on this machine out of the clean install.
  it('is a throwaway one for every variable that names it', () => {
    const home = path.join('tmp', 'run', 'home');
    expect(homeEnvironment(home)).toEqual({
      HOME: home,
      USERPROFILE: home,
      APPDATA: path.join(home, 'AppData', 'Roaming'),
    });
  });
});

describe('launching the editor', () => {
  const profile = path.join('tmp', 'p');

  it('loads the development tree unless told the extension is installed', () => {
    const args = editorArguments({ profile, workspace: 'w' });
    expect(args.some((a) => a.startsWith('--extensionDevelopmentPath='))).toBe(true);
    expect(args).toContain('--disable-extensions');
    expect(args.at(-1)).toBe('w');
  });

  it('loads an installed extension from the extensions folder', () => {
    const args = editorArguments({ profile, installed: true, extensions: 'ext' });
    expect(args.some((a) => a.startsWith('--extensionDevelopmentPath'))).toBe(false);
    expect(args).not.toContain('--disable-extensions');
    expect(args).toContain('--extensions-dir=ext');
  });
});

describe('what is left behind', () => {
  const processes = [
    {
      pid: 1,
      parent: 0,
      command: 'dotnet C:\\Temp\\run\\extensions\\a\\OutboundLens.Analyzer.dll',
    },
    { pid: 2, parent: 0, command: 'notepad.exe' },
    { pid: 3, parent: 0, command: 'node clean-install.ts c:\\temp\\run' },
  ];

  it('finds processes that run from the throwaway folders, but not this one', () => {
    expect(leftoverProcesses(processes, 'C:\\temp\\run', 3).map((p) => p.pid)).toEqual([1]);
  });

  it('names files that were added, removed or changed', () => {
    expect(
      changedFiles(
        new Map([
          ['a', '1'],
          ['b', '2'],
          ['c', '3'],
        ]),
        new Map([
          ['a', '1'],
          ['b', '9'],
          ['d', '4'],
        ]),
      ),
    ).toEqual(['b', 'c', 'd']);
  });
});

describe('the command', () => {
  it('passes when every step passes, one line each', async () => {
    const f = fake({}, [
      { name: 'scan', ok: true },
      { name: 'inspector', ok: true, detail: '2 pieces' },
    ]);
    expect(await main(['--vsix', VSIX], f.deps, f.print)).toBe(0);
    expect(f.lines).toContain('PASS scan');
    expect(f.lines).toContain('PASS inspector: 2 pieces');
    expect(f.commands[0]).toContain('--install-extension');
  });

  it('fails when a step fails', async () => {
    const f = fake({}, [{ name: 'scan', ok: false, detail: 'no graph' }]);
    expect(await main(['--vsix', VSIX], f.deps, f.print)).toBe(1);
    expect(f.lines).toContain('FAIL scan: no graph');
  });

  it('fails when the install fails', async () => {
    const f = fake({ run: () => ({ status: 1, output: 'corrupt package' }) });
    expect(await main(['--vsix', VSIX], f.deps, f.print)).toBe(1);
    expect(f.lines.join('\n')).toContain('corrupt package');
  });

  it.each([
    ['the arguments are wrong', {}, []],
    ['the package is missing', { exists: () => false }, ['--vsix', VSIX]],
    [
      'the editor is missing',
      { findEditor: () => Promise.reject(new Error('no editor')) },
      ['--vsix', VSIX],
    ],
    ['no-network is asked for on Windows', {}, ['--vsix', VSIX, '--no-network']],
  ])('stops with 2 when %s', async (_, overrides, argv) => {
    const f = fake(overrides);
    expect(await main(argv, f.deps, f.print)).toBe(2);
    expect(f.commands).toEqual([]);
  });
});

// An editor's debugging port cannot be reached from outside its network namespace, so the whole
// check is started again inside one.
describe('the no-network run', () => {
  const argv = ['--vsix', VSIX, '--version', 'minimum', '--no-network'];

  it('finds the editor first, then starts the check again without a network', async () => {
    const inside: (readonly string[])[] = [];
    const f = fake({
      platform: 'linux',
      isolate: (args) => {
        inside.push(args);
        return 1;
      },
    });
    expect(await main(argv, f.deps, f.print)).toBe(1);
    expect(f.commands).toEqual([]);
    expect(inside).toEqual([
      [
        '--vsix',
        VSIX,
        '--version',
        EDITOR.version,
        '--theme',
        'Default Dark Modern',
        '--no-network',
      ],
    ]);
  });

  it('runs the checks, once inside', async () => {
    const f = fake({
      platform: 'linux',
      isolated: true,
      isolate: () => {
        throw new Error('started again');
      },
    });
    expect(await main(argv, f.deps, f.print)).toBe(0);
    expect(f.commands).not.toEqual([]);
  });
});

describe("the editor's own traffic (findings R-008 and R-011)", () => {
  it('makes exactly the hosts a bare editor reads at startup unresolvable, and nothing else', () => {
    expect(EDITOR_ARGS).toEqual([
      '--host-resolver-rules=MAP main.vscode-cdn.net ~NOTFOUND, MAP redirector.gvt1.com ~NOTFOUND',
    ]);
  });
});
