/**
 * `npm run release:icon` (Feature 10, research R4): renders docs/media/source/icon.svg to the
 * committed src/extension/media/icon.png with a headless browser. Run by hand: a browser's PNG
 * output is not the same from one version to the next, so the build never makes it.
 *
 * Exit codes: 0 written, 2 no browser or no picture.
 */
import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { isMain } from './lib/is-main.ts';
import { findBrowser } from './measure-graph.ts';

const ROOT = path.resolve(import.meta.dirname, '..');

function main(): number {
  const source = path.join(ROOT, 'docs', 'media', 'source', 'icon.svg');
  const target = path.join(ROOT, 'src', 'extension', 'media', 'icon.png');
  const profile = mkdtempSync(path.join(tmpdir(), 'outboundlens-icon-'));
  try {
    rmSync(target, { force: true });
    spawnSync(
      findBrowser(),
      [
        `--user-data-dir=${profile}`,
        '--headless=new',
        '--no-first-run',
        '--do-not-de-elevate',
        '--edge-skip-compat-layer-relaunch',
        '--disable-sync',
        '--hide-scrollbars',
        '--default-background-color=00000000',
        '--window-size=256,256',
        `--screenshot=${target}`,
        pathToFileURL(source).href,
      ],
      { stdio: 'ignore', timeout: 60_000 },
    );
    if (!existsSync(target)) {
      console.error('The browser wrote no picture.');
      return 2;
    }
    console.log(`Wrote ${path.relative(ROOT, target)}`);
    return 0;
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error));
    return 2;
  } finally {
    rmSync(profile, { recursive: true, force: true, maxRetries: 8 });
  }
}

if (isMain(import.meta.url)) process.exitCode = main();
