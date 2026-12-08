import { spawn } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import process from 'node:process';
import { isMain } from './lib/is-main.ts';

/**
 * Root aggregate commands (contracts/developer-commands.md): `build`, `check`, `test`,
 * `package` and `package:verify` each run their component scripts in order. A component
 * whose script does not exist yet is skipped with an explicit "not yet present" line; later
 * tasks add the scripts, and T094 removes the skip once every component exists.
 */

export const AGGREGATES: Record<string, readonly string[]> = {
  build: ['contracts:generate', 'build:analyzer', 'build:webview', 'build:extension'],
  check: ['format:check', 'lint', 'typecheck', 'contracts:check'],
  test: [
    'test:scripts-unit',
    'test:extension-unit',
    'test:webview-unit',
    'test:analyzer-unit',
    'test:analyzer-integration',
    'test:extension-integration',
    'test:extension-e2e',
  ],
  package: ['package:vsix'],
  'package:verify': ['package:verify-vsix'],
};

export async function runAggregate(
  name: string,
  scripts: Record<string, string>,
  runNpmScript: (script: string) => Promise<number>,
  print: (line: string) => void,
): Promise<number> {
  const steps = AGGREGATES[name];
  if (steps === undefined) {
    print(`Unknown aggregate: ${name}. Known: ${Object.keys(AGGREGATES).join(', ')}`);
    return 1;
  }
  for (const step of steps) {
    if (scripts[step] === undefined) {
      print(`[${name}] skip ${step}: not yet present`);
      continue;
    }
    print(`[${name}] ${step}`);
    const code = await runNpmScript(step);
    if (code !== 0) {
      print(`[${name}] ${step} failed with exit code ${String(code)}`);
      return code;
    }
  }
  return 0;
}

/** Runs `npm run <script>` with inherited stdio, through npm's own CLI (no shell). */
function npmScriptRunner(): (script: string) => Promise<number> {
  const npmCli = process.env['npm_execpath'];
  return (script) =>
    new Promise((resolve) => {
      const child =
        npmCli === undefined
          ? spawn('npm', ['run', script], { stdio: 'inherit', shell: false })
          : spawn(process.execPath, [npmCli, 'run', script], { stdio: 'inherit', shell: false });
      child.on('error', () => {
        resolve(1);
      });
      child.on('close', (code) => {
        resolve(code ?? 1);
      });
    });
}

if (isMain(import.meta.url)) {
  const manifest = JSON.parse(readFileSync(join(process.cwd(), 'package.json'), 'utf8')) as {
    scripts?: Record<string, string>;
  };
  process.exitCode = await runAggregate(
    process.argv[2] ?? '',
    manifest.scripts ?? {},
    npmScriptRunner(),
    (line) => {
      console.log(line);
    },
  );
}
