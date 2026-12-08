import { dirname, join } from 'node:path';
import process from 'node:process';
import { createCommandRunner, type CommandRunner } from './lib/command-runner.ts';
import { isMain } from './lib/is-main.ts';

/** Checks the toolchain listed in FR-019a and names any missing or unsupported tool. */

export interface PrerequisiteResult {
  tool: string;
  ok: boolean;
  message: string;
}

export interface PrerequisiteEnvironment {
  platform: NodeJS.Platform;
  nodeVersion: string;
  /** `npm_config_user_agent`, set when running under `npm run`. */
  npmUserAgent: string | undefined;
  /** How to run npm when there is no user agent. Defaults to `npm --version`. */
  npmCommand?: { command: string; args: string[] };
}

const MIN_GIT = [2, 39] as const;
const MIN_NODE_MAJOR = 24;
const MIN_NPM_MAJOR = 11;
const DOTNET_SDK = '10.0.404';
const DOCS = 'See docs/development.md.';

function parseVersion(text: string): number[] | null {
  const match = /(\d+)\.(\d+)(?:\.(\d+))?/.exec(text);
  if (match === null) return null;
  return [Number(match[1]), Number(match[2]), Number(match[3] ?? 0)];
}

function atLeast(version: number[], minimum: readonly number[]): boolean {
  for (let i = 0; i < minimum.length; i++) {
    const v = version[i] ?? 0;
    const m = minimum[i] ?? 0;
    if (v !== m) return v > m;
  }
  return true;
}

const pass = (tool: string, found: string): PrerequisiteResult => ({
  tool,
  ok: true,
  message: `${tool} ${found}`,
});
const failure = (tool: string, message: string): PrerequisiteResult => ({
  tool,
  ok: false,
  message: `${message} ${DOCS}`,
});

async function checkGit(runner: CommandRunner): Promise<PrerequisiteResult> {
  const result = await runner.run('git', ['--version']);
  const minimum = MIN_GIT.join('.');
  if (result.kind !== 'completed' || result.exitCode !== 0) {
    return failure('Git', `Git is not installed. Install Git ${minimum} or later.`);
  }
  const version = parseVersion(result.stdout);
  const found = version?.join('.') ?? result.stdout.trim();
  if (version === null || !atLeast(version, MIN_GIT)) {
    return failure('Git', `Git is unsupported (found ${found}). Install Git ${minimum} or later.`);
  }
  return pass('Git', found);
}

function checkNode(nodeVersion: string): PrerequisiteResult {
  const version = parseVersion(nodeVersion);
  if (version === null || (version[0] ?? 0) < MIN_NODE_MAJOR) {
    return failure(
      'Node.js',
      `Node.js is unsupported (found ${nodeVersion}). Install Node.js ${String(MIN_NODE_MAJOR)} LTS or later.`,
    );
  }
  return pass('Node.js', nodeVersion);
}

async function checkNpm(
  runner: CommandRunner,
  env: PrerequisiteEnvironment,
): Promise<PrerequisiteResult> {
  let found: string | undefined = /\bnpm\/(\S+)/.exec(env.npmUserAgent ?? '')?.[1];
  if (found === undefined) {
    const npm = env.npmCommand ?? { command: 'npm', args: [] };
    const result = await runner.run(npm.command, [...npm.args, '--version']);
    if (result.kind !== 'completed' || result.exitCode !== 0) {
      return failure('npm', `npm is not installed. Install npm ${String(MIN_NPM_MAJOR)} or later.`);
    }
    found = result.stdout.trim();
  }
  const version = parseVersion(found);
  if (version === null || (version[0] ?? 0) < MIN_NPM_MAJOR) {
    return failure(
      'npm',
      `npm is unsupported (found ${found}). Install npm ${String(MIN_NPM_MAJOR)} or later.`,
    );
  }
  return pass('npm', found);
}

async function checkDotnet(runner: CommandRunner): Promise<PrerequisiteResult> {
  const tool = '.NET SDK';
  const result = await runner.run('dotnet', ['--version']);
  if (result.kind === 'not-found') {
    return failure(
      tool,
      `The .NET SDK is not installed. Install the .NET 10 SDK (${DOTNET_SDK} or a later 10.0.x).`,
    );
  }
  if (result.exitCode !== 0) {
    return failure(
      tool,
      `No installed .NET SDK satisfies global.json. Install the .NET 10 SDK (${DOTNET_SDK} or a later 10.0.x).`,
    );
  }
  const found = result.stdout.trim();
  const version = parseVersion(found);
  if (
    version === null ||
    version[0] !== 10 ||
    version[1] !== 0 ||
    !atLeast(version, [10, 0, 404])
  ) {
    return failure(
      tool,
      `The .NET SDK is unsupported (found ${found}). Install the .NET 10 SDK (${DOTNET_SDK} or a later 10.0.x).`,
    );
  }
  return pass(tool, found);
}

async function checkXvfb(runner: CommandRunner): Promise<PrerequisiteResult> {
  const result = await runner.run('xvfb-run', ['--help']);
  if (result.kind === 'not-found') {
    return failure(
      'xvfb',
      'xvfb-run is not installed. The VS Code test harnesses need a virtual display on Linux: install xvfb (e.g. `sudo apt-get install xvfb`).',
    );
  }
  return pass('xvfb', 'xvfb-run');
}

export async function checkPrerequisites(
  runner: CommandRunner,
  env: PrerequisiteEnvironment,
): Promise<PrerequisiteResult[]> {
  const results = [
    await checkGit(runner),
    checkNode(env.nodeVersion),
    await checkNpm(runner, env),
    await checkDotnet(runner),
  ];
  if (env.platform === 'linux') results.push(await checkXvfb(runner));
  return results;
}

/** Prints one line per tool and returns the exit code: 0 when all pass, 2 otherwise. */
export async function runPrerequisiteCheck(
  runner: CommandRunner,
  env: PrerequisiteEnvironment,
  print: (line: string) => void,
): Promise<number> {
  const results = await checkPrerequisites(runner, env);
  for (const r of results)
    print(`${r.ok ? 'OK  ' : 'FAIL'} ${r.ok ? r.message : `${r.tool}: ${r.message}`}`);
  return results.every((r) => r.ok) ? 0 : 2;
}

if (isMain(import.meta.url)) {
  const code = await runPrerequisiteCheck(
    createCommandRunner(),
    {
      platform: process.platform,
      nodeVersion: process.versions.node,
      npmUserAgent: process.env['npm_config_user_agent'],
      // On Windows npm is a .cmd shim, which cannot be spawned without a shell; run its CLI with node.
      ...(process.platform === 'win32'
        ? {
            npmCommand: {
              command: process.execPath,
              args: [join(dirname(process.execPath), 'node_modules', 'npm', 'bin', 'npm-cli.js')],
            },
          }
        : {}),
    },
    (line) => {
      console.log(line);
    },
  );
  process.exitCode = code;
}
