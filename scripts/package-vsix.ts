/**
 * `npm run package` (FR-030): packages src/extension into artifacts/outboundlens-<version>.vsix with
 * `vsce package --no-dependencies` (everything the extension needs is bundled into dist/). The root
 * LICENSE is copied in for the duration of packaging so the VSIX carries it.
 *
 * Exit codes: 0 packaged, 1 vsce failed, 2 the build output is missing.
 */
import { spawnSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { isMain } from './lib/is-main.ts';

const root = join(import.meta.dirname, '..');
const extensionDir = join(root, 'src', 'extension');
const artifactsDir = join(root, 'artifacts');

export function vsixName(version: string): string {
  return `outboundlens-${version}.vsix`;
}

function main(): number {
  const required = [
    'dist/extension.js',
    'dist/webview/main.js',
    'dist/analyzer/OutboundLens.Analyzer.dll',
  ];
  const missing = required.filter((path) => !existsSync(join(extensionDir, path)));
  if (missing.length > 0) {
    console.error(`Build output missing (${missing.join(', ')}). Run npm run build first.`);
    return 2;
  }

  const { version } = JSON.parse(readFileSync(join(extensionDir, 'package.json'), 'utf8')) as {
    version: string;
  };
  mkdirSync(artifactsDir, { recursive: true });
  for (const old of readdirSync(artifactsDir).filter((f) => f.endsWith('.vsix'))) {
    rmSync(join(artifactsDir, old));
  }

  const license = join(extensionDir, 'LICENSE');
  copyFileSync(join(root, 'LICENSE'), license);
  try {
    const vsce = join(root, 'node_modules', '@vscode', 'vsce', 'vsce');
    const result = spawnSync(
      process.execPath,
      [vsce, 'package', '--no-dependencies', '--out', join(artifactsDir, vsixName(version))],
      { cwd: extensionDir, stdio: 'inherit', shell: false },
    );
    return result.status === 0 ? 0 : 1;
  } finally {
    rmSync(license, { force: true });
  }
}

if (isMain(import.meta.url)) {
  process.exitCode = main();
}
