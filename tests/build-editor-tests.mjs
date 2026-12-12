// Bundles the editor test suites (tests/extension-integration, tests/extension-e2e) to CommonJS under
// out/editor-tests so Mocha can load them inside the VS Code extension host, where `vscode` is CJS-only.
import { readdirSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { build } from 'esbuild';

const suites = [
  'extension-integration',
  'extension-navigation',
  'extension-lifecycle',
  'extension-e2e',
];
const entryPoints = suites.flatMap((suite) =>
  readdirSync(join('tests', suite), { recursive: true, encoding: 'utf8' })
    .filter((file) => file.endsWith('.test.ts'))
    .map((file) => join('tests', suite, file)),
);

rmSync('out/editor-tests', { recursive: true, force: true });
await build({
  entryPoints,
  outbase: 'tests',
  outdir: 'out/editor-tests',
  outExtension: { '.js': '.cjs' },
  bundle: true,
  platform: 'node',
  format: 'cjs',
  target: 'node22',
  external: ['vscode', 'mocha'],
  sourcemap: 'inline',
  logLevel: 'warning',
});
