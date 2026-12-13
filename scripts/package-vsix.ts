/**
 * `npm run package` (FR-030; Feature 10, research R1): packages src/extension into
 * artifacts/outboundlens-<version>.vsix with `vsce package --no-dependencies` (everything the
 * extension needs is bundled into dist/). The licence, changelog and third-party notices are placed
 * beside it for the duration of packaging. The archive's dates come from the commit
 * (`SOURCE_DATE_EPOCH`), so that the same revision gives the same bytes.
 *
 * Exit codes: 0 packaged, 1 vsce failed, 2 the build output is missing.
 */
import { spawnSync } from 'node:child_process';
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { join } from 'node:path';
import { isMain } from './lib/is-main.ts';
import { notices, shippedComponents } from './third-party.ts';

const root = join(import.meta.dirname, '..');
const extensionDir = join(root, 'src', 'extension');
const artifactsDir = join(root, 'artifacts');

export function vsixName(version: string): string {
  return `outboundlens-${version}.vsix`;
}

/** Where the listing page's relative links lead once it is read away from the repository. */
const REPOSITORY = 'https://github.com/huzaifa7/OutboundLens';

/** The commit's time in seconds, unless a time is already set; undefined outside a repository. */
export function sourceDateEpoch(set: string | undefined): string | undefined {
  if (set) return set;
  const log = spawnSync('git', ['log', '-1', '--format=%ct'], { cwd: root, encoding: 'utf8' });
  const time = log.status === 0 ? log.stdout.trim() : '';
  return /^\d+$/.test(time) ? time : undefined;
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

  const epoch = sourceDateEpoch(process.env['SOURCE_DATE_EPOCH']);
  if (epoch === undefined) {
    console.error('No SOURCE_DATE_EPOCH and no commit to take one from.');
    return 2;
  }
  const license = join(extensionDir, 'LICENSE');
  const changelog = join(extensionDir, 'CHANGELOG.md');
  const third = join(extensionDir, 'THIRD-PARTY-NOTICES.md');
  try {
    copyFileSync(join(root, 'LICENSE'), license);
    copyFileSync(join(root, 'CHANGELOG.md'), changelog);
    writeFileSync(third, notices(shippedComponents(root)));
    const vsce = join(root, 'node_modules', '@vscode', 'vsce', 'vsce');
    const result = spawnSync(
      process.execPath,
      [
        vsce,
        'package',
        '--no-dependencies',
        '--baseContentUrl',
        `${REPOSITORY}/blob/main/src/extension`,
        '--baseImagesUrl',
        `${REPOSITORY}/raw/main/src/extension`,
        '--out',
        join(artifactsDir, vsixName(version)),
      ],
      {
        cwd: extensionDir,
        stdio: 'inherit',
        shell: false,
        env: { ...process.env, SOURCE_DATE_EPOCH: epoch },
      },
    );
    return result.status === 0 ? 0 : 1;
  } finally {
    for (const copy of [license, changelog, third]) rmSync(copy, { force: true });
  }
}

if (isMain(import.meta.url)) {
  process.exitCode = main();
}
