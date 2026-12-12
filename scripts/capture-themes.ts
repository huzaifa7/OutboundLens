/**
 * Saves the theme colours the panel reads, from a real VS Code (Feature 9, spec FR-019, research R7).
 *
 * Starts the VS Code held in `.vscode-test` once for each of the four themes, with a throwaway
 * profile, reads the value of every `--vscode-*` variable the panel's style sheets use through the
 * editor's debugging port, and writes `tests/fixtures/themes/<theme>.json`. The captures are checked
 * in, so the colour checks need no editor. Run by hand when the style sheets or VS Code change:
 *
 *   node scripts/capture-themes.ts
 *
 * Set OUTBOUNDLENS_VSCODE to a VS Code executable to use another build.
 */
import { spawn, spawnSync, type ChildProcess } from 'node:child_process';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';

const ROOT = path.resolve(import.meta.dirname, '..');
const OUT = path.join(ROOT, 'tests', 'fixtures', 'themes');
const SHEETS = ['src/webview/src/styles.css', 'src/webview/src/graph/graph.css'];

/** The checked-in name, and the name VS Code gives the built-in theme. */
const THEMES: [string, string, string][] = [
  ['light', 'Default Light Modern', 'vs'],
  ['dark', 'Default Dark Modern', 'vs-dark'],
  ['high-contrast-dark', 'Default High Contrast', 'hc-black'],
  ['high-contrast-light', 'Default High Contrast Light', 'hc-light'],
];

function variablesUsed(): string[] {
  const names = new Set<string>();
  for (const sheet of SHEETS) {
    const css = readFileSync(path.join(ROOT, sheet), 'utf8');
    for (const [name] of css.matchAll(/--vscode-[\w-]+/g)) names.add(name);
  }
  return [...names].sort();
}

function findEditor(): string {
  if (process.env.OUTBOUNDLENS_VSCODE) return process.env.OUTBOUNDLENS_VSCODE;
  const folder = path.join(ROOT, '.vscode-test');
  const builds = existsSync(folder)
    ? readdirSync(folder)
        .filter((name) => name.startsWith('vscode-'))
        .sort()
    : [];
  const newest = builds.at(-1);
  if (newest === undefined)
    throw new Error('No VS Code in .vscode-test. Run `npm run test:e2e` once.');
  const exe =
    process.platform === 'win32'
      ? 'Code.exe'
      : process.platform === 'darwin'
        ? 'Visual Studio Code.app/Contents/MacOS/Electron'
        : 'code';
  return path.join(folder, newest, exe);
}

/** Stops the editor this script started, and the processes it started, by id. */
function stop(child: ChildProcess) {
  if (child.pid === undefined) return;
  if (process.platform === 'win32')
    spawnSync('taskkill', ['/PID', String(child.pid), '/T', '/F'], { stdio: 'ignore' });
  else child.kill('SIGKILL');
}

async function page(port: string | undefined): Promise<string> {
  for (let attempt = 0; attempt < 200; attempt += 1) {
    try {
      const list = (await (await fetch(`http://127.0.0.1:${port ?? ''}/json/list`)).json()) as {
        type: string;
        url: string;
        webSocketDebuggerUrl: string;
      }[];
      const workbench = list.find(
        (target) => target.type === 'page' && /workbench/.test(target.url),
      );
      if (workbench) return workbench.webSocketDebuggerUrl;
    } catch {
      // The editor is still starting.
    }
    await sleep(250);
  }
  throw new Error('The editor did not open a workbench page.');
}

function evaluate(
  socketUrl: string,
  expression: string,
): Promise<{ values: Record<string, string>; theme: string }> {
  return new Promise((resolve, reject) => {
    const socket = new WebSocket(socketUrl);
    socket.addEventListener('error', reject);
    socket.addEventListener('open', () => {
      socket.send(
        JSON.stringify({
          id: 1,
          method: 'Runtime.evaluate',
          params: { expression, returnByValue: true, awaitPromise: true },
        }),
      );
    });
    socket.addEventListener('message', (event) => {
      const message = JSON.parse(String(event.data)) as {
        id?: number;
        result: {
          exceptionDetails?: { text: string };
          result: { value: { values: Record<string, string>; theme: string } };
        };
      };
      if (message.id !== 1) return;
      socket.close();
      if (message.result.exceptionDetails) reject(new Error(message.result.exceptionDetails.text));
      else resolve(message.result.result.value);
    });
  });
}

async function capture(themeName: string, wanted: string, names: string[], editor: string) {
  const profile = await mkdtemp(path.join(tmpdir(), 'outboundlens-theme-'));
  const settings = path.join(profile, 'data', 'User');
  await mkdir(settings, { recursive: true });
  await writeFile(
    path.join(settings, 'settings.json'),
    JSON.stringify({
      'workbench.colorTheme': themeName,
      'window.autoDetectColorScheme': false,
      'window.autoDetectHighContrast': false,
      'workbench.startupEditor': 'none',
      'telemetry.telemetryLevel': 'off',
      'update.mode': 'none',
      'security.workspace.trust.enabled': false,
    }),
  );
  const child = spawn(
    editor,
    [
      `--user-data-dir=${path.join(profile, 'data')}`,
      `--extensions-dir=${path.join(profile, 'extensions')}`,
      '--remote-debugging-port=0',
      '--disable-extensions',
      '--skip-welcome',
      '--skip-release-notes',
      '--disable-updates',
      '--new-window',
    ],
    { stdio: 'ignore' },
  );
  try {
    const portFile = path.join(profile, 'data', 'DevToolsActivePort');
    for (let attempt = 0; attempt < 200 && !existsSync(portFile); attempt += 1) await sleep(250);
    const port = readFileSync(portFile, 'utf8').split('\n')[0];
    const socket = await page(port);
    const read = `(async () => {
      const names = ${JSON.stringify(names)};
      const read = () => {
        const roots = [document.documentElement, document.querySelector('.monaco-workbench'), document.body];
        const values = {};
        for (const name of names) {
          for (const root of roots) {
            const value = root ? getComputedStyle(root).getPropertyValue(name).trim() : '';
            if (value) { values[name] = value; break; }
          }
        }
        return values;
      };
      // The editor starts in its default dark colours and then loads the chosen theme, so the
      // values count only once the theme's class is on and they have stopped changing.
      let before = '';
      for (let attempt = 0; attempt < 120; attempt += 1) {
        const values = read();
        const marks = new Set([...(document.body?.classList ?? []), ...(document.querySelector('.monaco-workbench')?.classList ?? [])]);
        const now = JSON.stringify(values);
        if (marks.has(${JSON.stringify(wanted)}) && values['--vscode-foreground'] && values['--vscode-editor-background'] && now === before && attempt > 12) {
          return { values, theme: [...(document.body?.classList ?? [])].join(' ') };
        }
        before = now;
        await new Promise((done) => setTimeout(done, 400));
      }
      return { values: read(), version: '', theme: 'THEME NOT APPLIED: ' + [...(document.body?.classList ?? [])].join(' ') };
    })()`;
    const { values, theme: bodyClass } = await evaluate(socket, read);
    const folder = path.dirname(editor);
    const inner = readdirSync(folder).find((name) =>
      existsSync(path.join(folder, name, 'resources', 'app', 'package.json')),
    );
    const { version } = JSON.parse(
      readFileSync(path.join(folder, inner ?? '', 'resources', 'app', 'package.json'), 'utf8'),
    ) as { version: string };
    return { values, version, bodyClass };
  } finally {
    stop(child);
    await sleep(1500);
    await rm(profile, { recursive: true, force: true, maxRetries: 8 }).catch(() => undefined);
  }
}

const names = variablesUsed();
const editor = findEditor();
await mkdir(OUT, { recursive: true });
for (const [theme, themeName, wanted] of THEMES) {
  const { values, version, bodyClass } = await capture(themeName, wanted, names, editor);
  const missing = names.filter((name) => values[name] === undefined);
  await writeFile(
    path.join(OUT, `${theme}.json`),
    `${JSON.stringify({ theme, capturedFrom: `VS Code ${version}, ${new Date().toISOString().slice(0, 10)}`, variables: values }, null, 2)}\n`,
  );
  console.log(
    `${theme}: ${String(Object.keys(values).length)} of ${String(names.length)} variables (${bodyClass
      .split(' ')
      .filter((c) => c.startsWith('vs'))
      .join(' ')})${missing.length ? `; not set by this theme: ${missing.join(', ')}` : ''}`,
  );
}
