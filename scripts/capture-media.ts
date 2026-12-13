/**
 * `npm run release:media` (Feature 10, spec FR-021, FR-022): remakes the pictures in `docs/media/`
 * from the sample repository in a real editor, and records what they were made from. Each picture is
 * of the editor area only, so no title bar, path or account name can be in it.
 *
 * Needs `npm run build` and an editor in `.vscode-test`. Exit codes: 0 made, 2 something is missing.
 */
import { existsSync } from 'node:fs';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { click, clickButton, launchWorkbench, until, type Editor } from './editor-pass.ts';
import { isMain } from './lib/is-main.ts';
import { mediaRecord } from './lib/media.ts';

const ROOT = path.resolve(import.meta.dirname, '..');
const SAMPLE = path.join(ROOT, 'samples', 'shop-demo');
const MEDIA = path.join(ROOT, 'docs', 'media');

/** The same window on every machine, one picture pixel for each of the window's. */
const WINDOW = { width: 1280, height: 800, deviceScaleFactor: 1, mobile: false };

const SETTINGS = {
  'git.openRepositoryInParentFolders': 'never',
  'workbench.secondarySideBar.defaultVisibility': 'hidden',
};

async function shot(editor: Editor, name: string): Promise<void> {
  // The pointer is moved away, so that no label floats over the picture.
  await editor.panel.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 1, y: 1 });
  await sleep(1500);
  const clip = await editor.workbench.run<{ x: number; y: number; width: number; height: number }>(
    `(() => {
      const r = document.querySelector('.part.editor').getBoundingClientRect();
      return { x: r.x, y: r.y, width: r.width, height: r.height };
    })()`,
  );
  const reply = await editor.workbench.send('Page.captureScreenshot', {
    format: 'png',
    clip: { ...clip, scale: 1 },
  });
  await writeFile(path.join(MEDIA, name), Buffer.from((reply as { data: string }).data, 'base64'));
  console.log(`docs/media/${name}`);
}

/** Opens the sample in `theme`, scans it, runs `take` on the graph, and closes the editor. */
async function inTheme(theme: string, take: (editor: Editor) => Promise<void>): Promise<void> {
  const opened = await launchWorkbench(theme, SAMPLE, { settings: SETTINGS });
  try {
    await opened.workbench.send('Emulation.setDeviceMetricsOverride', WINDOW);
    await sleep(1000);
    // Ctrl+B hides the side bar, so that the panel has the width of the window.
    await opened.key('KeyB', 66, 2);
    const editor = await opened.openPanel();
    const { panel } = editor;
    await until(panel, "document.querySelector('button') !== null", 'the panel', 60);
    if (!(await clickButton(panel, 'Scan workspace'))) throw new Error('No scan button');
    await until(
      panel,
      "document.querySelector('.react-flow__node') !== null",
      'the graph to be drawn',
      90,
    );
    await sleep(1500);
    await clickButton(panel, 'Fit to view');
    // A notification would cover part of the picture.
    await editor.workbench.run(
      "document.querySelectorAll('.notifications-toasts').forEach((e) => e.remove()); true",
    );
    await take(editor);
    await editor.close();
  } catch (error) {
    await opened.close();
    throw error;
  }
}

async function main(): Promise<number> {
  if (!existsSync(path.join(ROOT, 'src', 'extension', 'dist', 'webview', 'main.js'))) {
    console.error('No built panel. Run npm run build first.');
    return 2;
  }
  await mkdir(MEDIA, { recursive: true });
  await inTheme('Default Dark Modern', async (editor) => {
    const { panel } = editor;
    await shot(editor, 'graph-dark.png');
    await click(panel, '.react-flow__node-dependency .graph-node');
    await until(
      panel,
      "document.querySelector('.graph-inspector') !== null",
      'the inspector to open',
      20,
    );
    await sleep(800);
    await clickButton(panel, 'Fit to view');
    await shot(editor, 'inspector-dark.png');
    await clickButton(panel, 'List');
    await shot(editor, 'list-dark.png');
  });
  await inTheme('Default Light Modern', (editor) => shot(editor, 'graph-light.png'));

  const record = mediaRecord(ROOT, [
    'graph-dark.png',
    'graph-light.png',
    'inspector-dark.png',
    'list-dark.png',
  ]);
  await writeFile(path.join(MEDIA, 'media.json'), `${JSON.stringify(record, null, 2)}\n`);
  return 0;
}

if (isMain(import.meta.url)) {
  void main().then(
    (code) => {
      process.exitCode = code;
    },
    (error: unknown) => {
      console.error(error instanceof Error ? error.message : String(error));
      process.exitCode = 2;
    },
  );
}
