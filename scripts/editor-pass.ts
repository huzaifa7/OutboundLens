/**
 * The check in a real VS Code, in the four themes (Feature 9, task T044, spec FR-019 and FR-023).
 *
 * Starts the VS Code held in `.vscode-test` with the built extension, once for each theme and with a
 * throwaway profile, opens the panel, scans the hostile fixture (which holds the planted canary),
 * uses the graph, the inspector, the filters and the list, and checks what a person would look at:
 * text, mark and focus contrast from the panel's computed styles, reflow at 320 px and 200% text, that
 * nothing from the repository ran or leaked, and that the panel made no request. The editor is
 * driven through its debugging port, as `capture-themes.ts` reads it.
 *
 *   node scripts/editor-pass.ts                    every theme, the hostile fixture
 *   node scripts/editor-pass.ts --theme=dark       one theme
 *   node scripts/editor-pass.ts --version=1.149.1  another VS Code build held in .vscode-test
 *   node scripts/editor-pass.ts --large            5,000 dependencies, and whether the editor stalls
 *   node scripts/editor-pass.ts --write-large=DIR  only writes that 5,000-dependency workspace to DIR,
 *                                                  to open by hand (the screen-reader pass uses it)
 *
 * Run by hand and recorded in `specs/010-webview-hardening/evidence/validation.md`; it needs a
 * display and a quiet machine, so it is not a CI job.
 */
import { spawn, spawnSync, type ChildProcess } from 'node:child_process';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { findSecretPiece } from '../tests/editor-support/canary.ts';
import { composite } from './lib/contrast.ts';
import {
  checkContrast,
  checkFocus,
  lowest,
  walkFocus,
  rgb,
  type Driver,
  type Problem,
  type ThemeName,
} from './measure-graph.ts';

const ROOT = path.resolve(import.meta.dirname, '..');

const THEMES: [ThemeName, string][] = [
  ['light', 'Default Light Modern'],
  ['dark', 'Default Dark Modern'],
  ['high-contrast-dark', 'Default High Contrast'],
  ['high-contrast-light', 'Default High Contrast Light'],
];

const argument = (name: string): string | undefined =>
  process.argv.find((a) => a.startsWith(`--${name}=`))?.slice(name.length + 3);

function findEditor(): string {
  if (process.env.OUTBOUNDLENS_VSCODE) return process.env.OUTBOUNDLENS_VSCODE;
  const folder = path.join(ROOT, '.vscode-test');
  const wanted = argument('version');
  const builds = existsSync(folder)
    ? readdirSync(folder)
        .filter((name) => name.startsWith('vscode-') && (!wanted || name.endsWith(wanted)))
        .sort()
    : [];
  const newest = builds.at(-1);
  if (newest === undefined) throw new Error('No matching VS Code in .vscode-test.');
  return path.join(folder, newest, 'Code.exe');
}

/** The editor's `resources/app`: beside the executable, or one folder down (Windows archives). */
export function appFolder(editor: string): string {
  const folder = path.dirname(editor);
  const found = ['', ...readdirSync(folder)]
    .map((name) => path.join(folder, name, 'resources', 'app'))
    .find((app) => existsSync(path.join(app, 'package.json')));
  if (found === undefined) throw new Error(`No VS Code application beside ${editor}`);
  return found;
}

export function versionOf(editor: string): string {
  return (
    JSON.parse(readFileSync(path.join(appFolder(editor), 'package.json'), 'utf8')) as {
      version: string;
    }
  ).version;
}

interface Message {
  id?: number;
  method?: string;
  params?: Record<string, unknown>;
  sessionId?: string;
  result?: Record<string, unknown>;
  error?: { message: string };
}

/** The browser-level debugging connection, with a session for each target. */
class Cdp {
  private nextId = 0;
  private readonly waiting = new Map<number, (message: Message) => void>();
  readonly events: Message[] = [];

  private readonly socket: WebSocket;

  private constructor(socket: WebSocket) {
    this.socket = socket;
    socket.addEventListener('message', (event) => {
      const message = JSON.parse(String(event.data)) as Message;
      if (typeof message.id === 'number') {
        const answer = this.waiting.get(message.id);
        this.waiting.delete(message.id);
        if (typeof answer === 'function') answer(message);
      } else {
        this.events.push(message);
      }
    });
  }

  static async connect(profile: string): Promise<Cdp> {
    const portFile = path.join(profile, 'data', 'DevToolsActivePort');
    for (let attempt = 0; attempt < 240 && !existsSync(portFile); attempt += 1) await sleep(250);
    const [port, route] = readFileSync(portFile, 'utf8').trim().split('\n');
    const socket = new WebSocket(`ws://127.0.0.1:${port ?? ''}${route ?? ''}`);
    await new Promise((resolve, reject) => {
      socket.addEventListener('open', resolve);
      socket.addEventListener('error', reject);
    });
    return new Cdp(socket);
  }

  send(
    method: string,
    params: object = {},
    sessionId?: string,
    patience = 60_000,
  ): Promise<Message> {
    const id = ++this.nextId;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.waiting.delete(id);
        reject(new Error(`${method}: no answer from the editor in ${String(patience / 1000)} s`));
      }, patience);
      this.waiting.set(id, (message) => {
        clearTimeout(timer);
        if (message.error) reject(new Error(`${method}: ${message.error.message}`));
        else resolve(message);
      });
      this.socket.send(JSON.stringify({ id, method, params, sessionId }));
    });
  }

  close(): void {
    this.socket.close();
  }
}

/** One page of the editor, as the colour and focus checks of `measure-graph.ts` see a page. */
export class Session implements Driver {
  contextId: number | undefined;
  readonly cdp: Cdp;
  readonly id: string;

  constructor(cdp: Cdp, id: string) {
    this.cdp = cdp;
    this.id = id;
  }

  async send(method: string, params: object = {}): Promise<unknown> {
    return (await this.cdp.send(method, params, this.id)).result;
  }

  /** The remote object for an expression, for asking the editor about a node. */
  async object(expression: string): Promise<string> {
    const reply = await this.cdp.send(
      'Runtime.evaluate',
      {
        expression,
        ...(this.contextId === undefined ? {} : { contextId: this.contextId }),
      },
      this.id,
    );
    const result = reply.result as { result: { objectId?: string } };
    if (result.result.objectId === undefined) throw new Error('No object for ' + expression);
    return result.result.objectId;
  }

  async run<T>(expression: string): Promise<T> {
    const reply = await this.cdp.send(
      'Runtime.evaluate',
      {
        expression,
        returnByValue: true,
        awaitPromise: true,
        ...(this.contextId === undefined ? {} : { contextId: this.contextId }),
      },
      this.id,
    );
    const result = reply.result as {
      exceptionDetails?: { text: string; exception?: { description?: string } };
      result: { value: T };
    };
    if (result.exceptionDetails)
      throw new Error(
        result.exceptionDetails.exception?.description ?? result.exceptionDetails.text,
      );
    return result.result.value;
  }
}

function stop(child: ChildProcess): void {
  if (child.pid === undefined) return;
  if (process.platform === 'win32') {
    spawnSync('taskkill', ['/PID', String(child.pid), '/T', '/F'], { stdio: 'ignore' });
  } else {
    // The editor was started as the leader of its own process group.
    try {
      process.kill(-child.pid, 'SIGKILL');
    } catch {
      // Already gone.
    }
  }
}

export interface Editor {
  workbench: Session;
  panel: Session;
  /** What the panel logged or tried to fetch, from the moment it was attached. */
  notes: { console: string[]; requests: string[]; violations: string[] };
  shot(file: string): Promise<void>;
  /** Closes the editor; false when it had to be killed although `quit` was asked for. */
  close(): Promise<boolean>;
}

// The editor's own local resource host serves the extension's files from disk; nothing is fetched
// from a network. Only the panel's two built files may come from it.
const ALLOWED_REQUEST =
  /^(vscode-webview|vscode-resource|data|blob|about):|^https:\/\/file\+\.vscode-resource\.vscode-cdn\.net\/.*\/dist\/webview\/main\.(js|css)$/;

export interface LaunchOptions {
  /** The editor's executable; the newest in `.vscode-test` when absent. */
  editor?: string;
  /** A folder the caller owns and removes, for the user data. A throwaway one when absent. */
  profile?: string;
  /** Load the extension installed in `extensions`, not the development tree. */
  installed?: boolean;
  extensions?: string;
  settings?: Record<string, unknown>;
  /** More arguments for the editor. */
  extraArgs?: readonly string[];
  /** Variables set over this process's own for the editor. */
  env?: Record<string, string>;
  /** Ask the editor to close and wait for it, so that what it leaves running can be seen. */
  quit?: boolean;
}

/** The arguments the editor is started with. */
export function editorArguments({
  profile,
  workspace,
  installed = false,
  extensions = path.join(profile, 'extensions'),
}: {
  profile: string;
  workspace?: string | undefined;
  installed?: boolean;
  extensions?: string | undefined;
}): string[] {
  return [
    `--user-data-dir=${path.join(profile, 'data')}`,
    `--extensions-dir=${extensions}`,
    '--remote-debugging-port=0',
    ...(installed
      ? []
      : [
          `--extensionDevelopmentPath=${path.join(ROOT, 'src', 'extension')}`,
          '--disable-extensions',
        ]),
    '--skip-welcome',
    '--skip-release-notes',
    '--disable-updates',
    '--new-window',
    // Continuous-integration machines on Linux have no sandbox helper.
    ...(process.platform === 'linux' ? ['--no-sandbox'] : []),
    ...(workspace === undefined ? [] : [workspace]),
  ];
}

export interface Workbench {
  workbench: Session;
  key(code: string, vk: number, modifiers?: number, text?: string): Promise<void>;
  /** Runs `OutboundLens: Open` and attaches to the panel's page. */
  openPanel(): Promise<Editor>;
  close(): Promise<boolean>;
}

export async function launch(
  themeName: string,
  workspace: string | undefined,
  options: LaunchOptions = {},
): Promise<Editor> {
  const opened = await launchWorkbench(themeName, workspace, options);
  try {
    return await opened.openPanel();
  } catch (error) {
    await opened.close();
    throw error;
  }
}

export async function launchWorkbench(
  themeName: string,
  workspace: string | undefined,
  options: LaunchOptions = {},
): Promise<Workbench> {
  const editor = options.editor ?? findEditor();
  const owned = options.profile === undefined;
  const profile = options.profile ?? (await mkdtemp(path.join(tmpdir(), 'outboundlens-pass-')));
  // A port file left by an earlier launch of the same profile would be read in place of the new one.
  await rm(path.join(profile, 'data', 'DevToolsActivePort'), { force: true });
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
      'chat.disableAIFeatures': true,
      'extensions.autoUpdate': false,
      'extensions.autoCheckUpdates': false,
      ...options.settings,
    }),
  );
  const child = spawn(
    editor,
    [
      ...(options.extraArgs ?? []),
      ...editorArguments({
        profile,
        workspace,
        installed: options.installed ?? false,
        extensions: options.extensions,
      }),
    ],
    {
      stdio: 'ignore',
      detached: process.platform !== 'win32',
      env: { ...process.env, ...options.env },
    },
  );
  const exited = new Promise<boolean>((resolve) => {
    child.once('exit', () => {
      resolve(true);
    });
  });
  const close = async (cdp?: Cdp): Promise<boolean> => {
    let byItself = !options.quit;
    if (options.quit && cdp) {
      await cdp.send('Browser.close', {}, undefined, 5_000).catch(() => undefined);
      byItself = await Promise.race([exited, sleep(30_000, false, { ref: false })]);
    }
    cdp?.close();
    if (!options.quit || !byItself) stop(child);
    await sleep(1500);
    if (owned)
      await rm(profile, { recursive: true, force: true, maxRetries: 8 }).catch(() => undefined);
    return byItself;
  };
  let cdp: Cdp | undefined;
  try {
    cdp = await Cdp.connect(profile);
    const attach = async (match: (info: { type: string; url: string }) => boolean) => {
      for (let attempt = 0; attempt < 240; attempt += 1) {
        const { targetInfos } = (await (cdp as Cdp).send('Target.getTargets')).result as {
          targetInfos: { targetId: string; type: string; url: string }[];
        };
        const found = targetInfos.find(match);
        if (found) {
          const reply = await (cdp as Cdp).send('Target.attachToTarget', {
            targetId: found.targetId,
            flatten: true,
          });
          return new Session(cdp as Cdp, (reply.result as { sessionId: string }).sessionId);
        }
        await sleep(250);
      }
      throw new Error('The editor did not show the page that was waited for.');
    };

    const workbench = await attach((t) => t.type === 'page' && /workbench/.test(t.url));
    for (let attempt = 0; attempt < 240; attempt += 1) {
      if (
        await workbench.run<boolean>(
          "document.querySelector('.monaco-workbench .statusbar') !== null",
        )
      )
        break;
      await sleep(250);
    }
    await sleep(2500);
    const key = async (code: string, vk: number, modifiers = 0, text?: string): Promise<void> => {
      const event = { key: code, code, windowsVirtualKeyCode: vk, modifiers };
      await workbench.send('Input.dispatchKeyEvent', {
        ...event,
        type: text === undefined ? 'rawKeyDown' : 'keyDown',
        ...(text === undefined ? {} : { text }),
      });
      await workbench.send('Input.dispatchKeyEvent', { ...event, type: 'keyUp' });
    };

    const browser = cdp;
    const openPanel = async (): Promise<Editor> => {
      await key('F1', 112);
      await sleep(1200);
      await workbench.send('Input.insertText', { text: 'OutboundLens: Open' });
      await sleep(1000);
      await key('Enter', 13, 0, '\r');

      const panel = await attach(
        (t) => t.type === 'iframe' && /vscode-webview:.*index\.html/.test(t.url),
      );
      const notes: Editor['notes'] = { console: [], requests: [], violations: [] };
      await panel.send('Runtime.enable');
      await panel.send('Log.enable');
      await panel.send('Network.enable');
      await panel.send('Page.enable');
      const tree = (await panel.send('Page.getFrameTree')) as {
        frameTree: { frame: { id: string } };
      };
      const rootFrame = tree.frameTree.frame.id;
      // The panel's own page is the frame inside the editor's frame for the Webview.
      for (let attempt = 0; attempt < 240 && panel.contextId === undefined; attempt += 1) {
        for (const event of browser.events) {
          if (event.method !== 'Runtime.executionContextCreated' || event.sessionId !== panel.id)
            continue;
          const context = (
            event.params as {
              context: { id: number; auxData?: { frameId?: string; isDefault?: boolean } };
            }
          ).context;
          if (context.auxData?.isDefault && context.auxData.frameId !== rootFrame)
            panel.contextId = context.id;
        }
        if (panel.contextId === undefined) await sleep(250);
      }
      if (panel.contextId === undefined)
        throw new Error('The panel page was not found inside the Webview frame.');
      // Collect what the panel logs and requests, from here on.
      const collect = (): void => {
        for (const event of cdp?.events.splice(0) ?? []) {
          if (event.sessionId !== panel.id) continue;
          const params = event.params ?? {};
          if (event.method === 'Network.requestWillBeSent') {
            const { url } = params.request as { url: string };
            if (!ALLOWED_REQUEST.test(url)) notes.requests.push(url);
          } else if (event.method === 'Runtime.consoleAPICalled') {
            const args = params.args as {
              value?: string | number | boolean;
              description?: string;
            }[];
            notes.console.push(args.map((a) => String(a.value ?? a.description ?? '')).join(' '));
          } else if (event.method === 'Log.entryAdded') {
            const entry = params.entry as { level: string; text: string };
            if (/Content Security Policy|Refused to/i.test(entry.text))
              notes.violations.push(entry.text);
            else if (entry.level === 'error') notes.console.push(entry.text);
          }
        }
      };
      const timer = setInterval(collect, 200);
      return {
        workbench,
        panel,
        notes,
        async shot(file: string) {
          const reply = await workbench.send('Page.captureScreenshot', { format: 'png' });
          await writeFile(file, Buffer.from((reply as { data: string }).data, 'base64'));
        },
        async close() {
          clearInterval(timer);
          return close(cdp);
        },
      };
    };
    return { workbench, key, openPanel, close: () => close(cdp) };
  } catch (error) {
    await close(cdp);
    throw error;
  }
}

export const click = async (panel: Session, selector: string): Promise<void> => {
  const at = await panel.run<{ x: number; y: number } | null>(`(() => {
    const e = document.querySelector(${JSON.stringify(selector)});
    if (!e) return null;
    e.scrollIntoView({ block: 'center' });
    const r = e.getBoundingClientRect();
    return { x: r.x + r.width / 2, y: r.y + r.height / 2 };
  })()`);
  if (!at) throw new Error(`Nothing to click: ${selector}`);
  for (const type of ['mousePressed', 'mouseReleased']) {
    await panel.send('Input.dispatchMouseEvent', {
      type,
      x: at.x,
      y: at.y,
      button: 'left',
      clickCount: 1,
    });
  }
};

export const clickButton = (panel: Session, label: string): Promise<boolean> =>
  panel.run<boolean>(`(() => {
    const b = [...document.querySelectorAll('button')].find((x) => x.textContent.trim() === ${JSON.stringify(label)});
    if (!b) return false;
    b.click();
    return true;
  })()`);

export async function until(
  panel: Session,
  expression: string,
  what: string,
  seconds = 120,
): Promise<void> {
  for (let attempt = 0; attempt < seconds * 4; attempt += 1) {
    if (await panel.run<boolean>(expression)) return;
    await sleep(250);
  }
  throw new Error(`Waited ${String(seconds)} s for ${what}`);
}

interface Result {
  theme: string;
  version: string;
  problems: Problem[];
  facts: string[];
  margins: string[];
}

/** Light, dark and the two high-contrast themes, each in its own editor. */
async function passForTheme(theme: ThemeName, themeName: string, version: string): Promise<Result> {
  const problems: Problem[] = [];
  const facts: string[] = [];
  const fail = (what: string): void => {
    problems.push({ theme, what });
  };
  for (const kind of ['text', 'mark', 'focus'] as const)
    lowest[kind] = { margin: Infinity, where: '' };
  const editor = await launch(themeName, path.join(ROOT, 'tests', 'fixtures', 'hostile'));
  try {
    const { panel } = editor;
    await until(panel, "document.querySelector('button') !== null", 'the panel to appear', 60);
    await panel.run('window.__outboundlensCorpusRan === undefined');
    await clickButton(panel, 'Scan workspace');
    await until(
      panel,
      "document.querySelector('.react-flow__node') !== null",
      'the graph to be drawn',
    );
    await sleep(800);
    const nodes = await panel.run<number>("document.querySelectorAll('.react-flow__node').length");
    facts.push(`scan complete, ${String(nodes)} nodes drawn`);

    // What came from the repository ran nothing and carries no handler, link or style of its own.
    const ran = await panel.run<boolean>('window.__outboundlensCorpusRan === true');
    if (ran) fail('a string from the repository ran as script');
    const planted = await panel.run<number>(
      'document.querySelectorAll(\'[onerror],[onclick],[onmouseover],[onload],a[href^="javascript:"]\').length',
    );
    if (planted > 0) fail(`${String(planted)} elements carry a handler or a script address`);
    facts.push(
      `script ran: ${ran ? 'YES' : 'no'}; handler or script address planted: ${String(planted)}`,
    );

    // The graph as it opens, then a dependency selected, and the inspector read.
    const scale = (): Promise<string | undefined> =>
      panel.run<string | undefined>(
        "document.querySelector('.react-flow__viewport')?.style.transform",
      );
    facts.push(`graph as opened: ${String(await scale())}`);
    await click(panel, '.react-flow__node-dependency .graph-node');
    await until(
      panel,
      "document.querySelector('.graph-inspector') !== null",
      'the inspector to open',
      20,
    );
    const evidence = await panel.run<number>(
      "document.querySelectorAll('.graph-inspector li[data-finding-id]').length",
    );
    if (evidence < 1) fail('the inspector showed no evidence');
    facts.push(`inspector open, ${String(evidence)} pieces of evidence`);

    // The canary, anywhere the panel holds it: text, attributes, titles and labels.
    const everything = await panel.run<string>(`(() => {
      const parts = [document.documentElement.outerHTML, document.body.innerText];
      for (const e of document.querySelectorAll('*')) for (const a of e.attributes) parts.push(a.value);
      return parts.join('\\n');
    })()`);
    const piece = findSecretPiece(everything);
    if (piece !== undefined) fail(`the planted secret appears in the panel (${piece})`);
    facts.push(`canary in the panel: ${piece === undefined ? 'no' : 'YES'}`);

    // The filters: a search and a category, then back to everything.
    await click(panel, '.filter-search');
    await panel.send('Input.insertText', { text: 'script' });
    await sleep(900);
    const searched = await panel.run<number>(
      "document.querySelectorAll('.react-flow__node').length",
    );
    await panel.run("[...document.querySelectorAll('.filter-reset')][0]?.click(); true");
    await sleep(500);
    const reset = await panel.run<number>("document.querySelectorAll('.react-flow__node').length");
    if (searched >= reset)
      fail(`the search did not narrow the graph (${String(searched)} of ${String(reset)})`);
    facts.push(
      `search narrowed ${String(reset)} nodes to ${String(searched)}, reset restored ${String(reset)}`,
    );
    await panel.run("document.querySelectorAll('.filter-categories input')[0]?.click(); true");
    await sleep(500);
    const category = await panel.run<number>(
      "document.querySelectorAll('.react-flow__node').length",
    );
    await panel.run("[...document.querySelectorAll('.filter-reset')][0]?.click(); true");
    await sleep(400);
    facts.push(`one category left ${String(category)} nodes`);

    // Contrast and focus, from the panel's computed styles in this editor's own colours.
    const baseText = await panel.run<string>(
      "getComputedStyle(document.documentElement).getPropertyValue('--vscode-editor-background').trim()",
    );
    const base = composite(rgb(baseText), rgb('#ffffff'));
    await click(panel, '.react-flow__node-dependency .graph-node');
    await sleep(500);
    problems.push(...(await checkContrast(panel, theme, base)));
    await clickButton(panel, 'Graph');
    await sleep(800);
    problems.push(...(await checkFocus(panel, theme, base)));
    let stops = await walkFocus(panel);
    if (stops.length === 0) {
      // The keys went to the editor around the panel: a real click gives the panel the keyboard.
      await click(panel, 'h1');
      stops = await walkFocus(panel);
    }
    if (stops.length === 0) fail('the tab walk reached nothing: no key arrived in the panel');
    facts.push(`tab stops: ${stops.map((stop) => stop.where).join(' > ')}`);

    // The List view, and back.
    await clickButton(panel, 'List');
    await sleep(500);
    facts.push(
      `list shows ${String(await panel.run<number>('document.querySelectorAll("li, tr").length'))} rows`,
    );
    await clickButton(panel, 'Graph');
    await sleep(500);

    // Reflow: the Webview's own frame is made 320 px wide, then the text is made 200%.
    const narrow = (px: number | null): Promise<unknown> =>
      editor.workbench.run(`(() => {
        const frame = document.querySelector('iframe.webview');
        if (!frame) return false;
        if (${String(px)} === null) { frame.style.removeProperty('width'); frame.style.removeProperty('max-width'); }
        else { frame.style.setProperty('width', '${String(px)}px', 'important'); frame.style.setProperty('max-width', '${String(px)}px', 'important'); }
        return true;
      })()`);
    for (const [label, scale] of [
      ['320 px wide', 1],
      ['320 px wide with text at 200%', 2],
    ] as const) {
      await narrow(320);
      await panel.run(
        `document.documentElement.style.setProperty('--vscode-font-size', '${String(13 * scale)}px'); true`,
      );
      await sleep(800);
      const reflow = await panel.run<{ wide: number; client: number }>(
        '({ wide: document.documentElement.scrollWidth, client: document.documentElement.clientWidth })',
      );
      if (reflow.client > 330)
        fail(`${label}: the frame could not be made narrow (${String(reflow.client)} px)`);
      else if (reflow.wide > reflow.client + 1)
        fail(
          `${label}: the page scrolls sideways (${String(reflow.wide)} px in ${String(reflow.client)} px)`,
        );
      facts.push(`${label}: ${String(reflow.wide)} px of content in ${String(reflow.client)} px`);
    }
    await narrow(null);
    await panel.run("document.documentElement.style.removeProperty('--vscode-font-size'); true");

    if (editor.notes.violations.length > 0)
      fail(
        `content security policy violations: ${editor.notes.violations.join(' | ').slice(0, 300)}`,
      );
    if (editor.notes.requests.length > 0)
      fail(`the panel asked for ${editor.notes.requests.join(', ').slice(0, 300)}`);
    facts.push(
      `policy violations: ${String(editor.notes.violations.length)}; requests outside the editor: ${String(editor.notes.requests.length)}; console errors: ${String(editor.notes.console.length)}`,
    );
    await editor.shot(path.join(tmpdir(), `outboundlens-pass-${theme}.png`));
  } finally {
    await editor.close();
  }
  return {
    theme,
    version,
    problems,
    facts,
    margins: [
      `text ${lowest.text.where}`,
      `mark ${lowest.mark.where}`,
      `focus ${lowest.focus.where}`,
    ],
  };
}

/** A workspace of 50 projects with 100 web addresses each: 5,000 dependencies, spec FR-023. */
async function largeWorkspace(into?: string): Promise<string> {
  const root = into ?? (await mkdtemp(path.join(tmpdir(), 'outboundlens-large-')));
  for (let project = 0; project < 50; project += 1) {
    const folder = path.join(root, `Service${String(project)}`);
    await mkdir(folder, { recursive: true });
    await writeFile(
      path.join(folder, `Service${String(project)}.csproj`),
      '<Project Sdk="Microsoft.NET.Sdk.Web">\n  <PropertyGroup>\n    <TargetFramework>net10.0</TargetFramework>\n  </PropertyGroup>\n</Project>\n',
    );
    const services: Record<string, unknown> = {};
    for (let i = 0; i < 100; i += 1)
      services[`S${String(i)}`] = {
        BaseUrl: `https://svc-${String(project)}-${String(i)}.invalid/`,
      };
    await writeFile(
      path.join(folder, 'appsettings.json'),
      JSON.stringify({ Services: services }, null, 2),
    );
  }
  return root;
}

/** Whether the editor itself, and the panel, stay able to answer while 5,000 dependencies are drawn. */
async function largePass(version: string): Promise<string[]> {
  const workspace = await largeWorkspace();
  const lines: string[] = [];
  const editor = await launch('Default Dark Modern', workspace);
  try {
    const { panel, workbench } = editor;
    await until(panel, "document.querySelector('button') !== null", 'the panel to appear', 60);
    const stalls = { workbench: 0, panel: 0 };
    let sampling = true;
    const watch = async (session: Session, name: 'workbench' | 'panel'): Promise<void> => {
      while (sampling) {
        const start = performance.now();
        await session.run('1');
        stalls[name] = Math.max(stalls[name], performance.now() - start);
        await sleep(100);
      }
    };
    const watching = [watch(workbench, 'workbench'), watch(panel, 'panel')];
    const started = performance.now();
    await clickButton(panel, 'Scan workspace');
    // Done when the panel says so and the graph holds a dependency as well as the applications.
    await until(
      panel,
      "document.body.innerText.includes('Scan complete') && document.querySelectorAll('.react-flow__node').length > 100",
      'the scan to finish and the graph to be drawn',
      600,
    );
    await until(
      panel,
      "(() => { const l = document.querySelector('.graph-busy'); return !l || !l.textContent; })()",
      'the drawing to finish',
      300,
    );
    const drawn = performance.now() - started;
    const nodes = await panel.run<number>("document.querySelectorAll('.react-flow__node').length");
    lines.push(
      `${version}: scan and draw ${(drawn / 1000).toFixed(1)} s from the click; ${String(nodes)} nodes drawn`,
    );
    const busy = await panel.run<string>(
      "document.querySelector('.graph-busy') ? 'status line present' : 'no status line'",
    );
    lines.push(`large graph: ${busy}`);
    // Interactions while the sampler runs.
    await clickButton(panel, 'Fit to view');
    await sleep(1500);
    await click(panel, '.react-flow__node-dependency .graph-node');
    await until(
      panel,
      "document.querySelector('.graph-inspector') !== null",
      'the inspector to open',
      60,
    );
    await sleep(1500);
    await panel.run("document.querySelectorAll('.filter-categories input')[0]?.click(); true");
    await sleep(3000);
    sampling = false;
    await Promise.all(watching);
    lines.push(
      `longest wait for an answer, over the scan, the draw and three interactions: editor window ${String(Math.round(stalls.workbench))} ms, panel ${String(Math.round(stalls.panel))} ms`,
    );
    await editor.shot(path.join(tmpdir(), 'outboundlens-pass-large.png'));
  } finally {
    await editor.close();
    await rm(workspace, { recursive: true, force: true, maxRetries: 8 }).catch(() => undefined);
  }
  return lines;
}

async function main(): Promise<void> {
  const writeLarge = argument('write-large');
  if (writeLarge !== undefined) {
    await largeWorkspace(path.resolve(writeLarge));
    console.log(`Wrote the 5,000-dependency workspace to ${path.resolve(writeLarge)}`);
    return;
  }
  const version = versionOf(findEditor());
  console.log(`VS Code ${version}, ${process.platform}`);
  if (process.argv.includes('--large')) {
    for (const line of await largePass(version)) console.log(line);
    return;
  }
  const only = argument('theme');
  let bad = false;
  for (const [theme, name] of THEMES) {
    if (only !== undefined && only !== theme) continue;
    console.log(`\n== ${theme} (${name}) ==`);
    try {
      const result = await passForTheme(theme, name, version);
      for (const fact of result.facts) console.log(`  ${fact}`);
      for (const margin of result.margins) console.log(`  thinnest ${margin}`);
      for (const problem of result.problems) console.log(`  PROBLEM ${problem.what}`);
      console.log(
        result.problems.length === 0 ? '  OK' : `  ${String(result.problems.length)} problems`,
      );
      if (result.problems.length > 0) bad = true;
    } catch (error) {
      bad = true;
      console.log(
        `  DID NOT COMPLETE: ${error instanceof Error ? error.message.split('\n')[0] : String(error)}`,
      );
    }
  }
  if (bad) process.exitCode = 1;
}

if (import.meta.main) await main();
