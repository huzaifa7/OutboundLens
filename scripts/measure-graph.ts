/**
 * Measures how quickly the graph appears and responds (Feature 5, SC-004 and SC-005; research R12),
 * how quickly the inspector shows a dependency's evidence (Feature 6, SC-004 and SC-009), and how
 * quickly a category change and a typed character change the graph (Feature 7, SC-004 and SC-005).
 *
 * Serves the built Webview under the extension's own content security policy, sends it generated scan
 * results, and drives an installed Chromium-based browser over its debugging protocol. Run by hand
 * after `npm run build`:
 *
 *   node scripts/measure-graph.ts          measure, headless
 *   node scripts/measure-graph.ts --show   open a graph of 3 applications and 30 dependencies (SC-003)
 *   node scripts/measure-graph.ts --screenshot graph.png   save a picture of such a graph
 *
 * Set OUTBOUNDLENS_BROWSER to the browser's path if it is not found.
 */
import { spawn, type ChildProcess } from 'node:child_process';
import { createHash, randomBytes, randomInt } from 'node:crypto';
import { existsSync } from 'node:fs';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { createServer, type Server } from 'node:http';
import { cpus, platform, release, tmpdir, totalmem } from 'node:os';
import path from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { pathToFileURL } from 'node:url';

const ROOT = path.resolve(import.meta.dirname, '..');
const DIST = path.join(ROOT, 'src/extension/dist/webview');
const WINDOW = { width: 1400, height: 900 };
const REPEATS = 5;

// The extension's own policy, loaded by path because the extension is a separate TypeScript project.
const { buildContentSecurityPolicy } = (await import(
  pathToFileURL(path.join(ROOT, 'src/extension/src/panel/csp.ts')).href
)) as { buildContentSecurityPolicy: (cspSource: string, nonce: string) => string };

interface Size {
  name: string;
  applications: number;
  dependencies: number;
  lines: number;
  /** How many pieces of evidence the first dependency has, if more than one. */
  evidence?: number;
}

const SIZES: Size[] = [
  { name: '200 nodes, 300 lines', applications: 20, dependencies: 180, lines: 300 },
  { name: '1,000 dependencies', applications: 20, dependencies: 1000, lines: 1000 },
];
const SHOWN: Size = { name: 'by eye', applications: 3, dependencies: 30, lines: 32 };
const INSPECTED: Size[] = [100, 500].map((evidence) => ({
  name: `inspector, ${String(evidence)} pieces of evidence`,
  applications: 20,
  dependencies: 180,
  lines: 300,
  evidence,
}));

const CATEGORIES = ['http-api', 'database', 'messaging', 'cache', 'storage', 'other'] as const;
const NAMES = [
  'orders',
  'billing',
  'catalog',
  'search',
  'identity',
  'shipping',
  'reports',
  'ledger',
  'payments',
  'stock',
  'audit',
  'mail',
  'pricing',
  'reviews',
  'accounts',
  'events',
];

const id = (text: string): string => createHash('sha256').update(text).digest('hex').slice(0, 32);
const word = (): string => NAMES[randomInt(NAMES.length)] ?? 'orders';

/** Made-up scan results, in the shape the extension sends them. */
function results({ applications, dependencies, lines, evidence = 1 }: Size) {
  const apps = Array.from({ length: applications }, (_, i) => ({
    id: id(`app ${String(i)}`),
    name: `${word()}-${i % 3 === 0 ? 'worker' : 'api'}-${String(i + 1)}`,
    kind: i % 3 === 0 ? 'worker' : 'web',
    workspaceFolder: 0,
    projectPath: `src/App${String(i)}/App${String(i)}.csproj`,
    rule: i % 3 === 0 ? 'app.worker_sdk' : 'app.web_sdk',
  }));
  const deps = Array.from({ length: dependencies }, (_, i) => ({
    id: id(`dependency ${String(i)}`),
    category: CATEGORIES[randomInt(CATEGORIES.length)] ?? 'other',
    status: i % 11 === 0 ? 'inferred' : i % 17 === 0 ? 'unresolved' : 'confirmed',
  }));
  const findings = deps.map((_, i) => ({
    id: id(`finding ${String(i)}`),
    status: 'confirmed',
    kind: 'web_address',
    label: `${word()}-${String(i + 1)}.invalid`,
    maskedValue: 'https://example.invalid/',
    location: { filePath: 'appsettings.json', line: i + 1, column: 1 },
    workspaceFolder: 0,
    configKeyPath: `Services:S${String(i)}`,
    isLocal: false,
    isGitIgnored: false,
  }));
  // The last few dependencies belong to nobody; each other one has at least one line.
  const owned = dependencies - Math.min(5, Math.floor(dependencies / 10));
  const pairs = new Set<string>();
  const attributions: {
    applicationId: string;
    dependencyId: string;
    via: string;
    findingIds: string[];
  }[] = [];
  const attribute = (application: number, dependency: number): void => {
    const applicationId = apps[application]?.id ?? '';
    const dependencyId = deps[dependency]?.id ?? '';
    if (pairs.has(applicationId + dependencyId)) return;
    pairs.add(applicationId + dependencyId);
    attributions.push({
      applicationId,
      dependencyId,
      via: attributions.length % 6 === 0 ? 'included' : 'own',
      findingIds: [findings[dependency]?.id ?? ''],
    });
  };
  for (let i = 0; i < owned; i++) attribute(randomInt(applications), i);
  // A dependency given extra evidence keeps one application, so each piece is listed once.
  const from = evidence > 1 ? 1 : 0;
  while (attributions.length < lines) {
    attribute(randomInt(applications), from + randomInt(owned - from));
  }
  const unassigned = deps.slice(owned).map((dependency, i) => ({
    dependencyId: dependency.id,
    status: i % 2 === 0 ? 'shared' : 'unattributed',
    reason: i % 2 === 0 ? 'library_shared' : 'no_owning_project',
    findingIds: [findings[owned + i]?.id ?? ''],
  }));
  // More evidence for the first dependency: code, in records of up to 100 each.
  const more = Array.from({ length: evidence - 1 }, (_, i) => ({
    id: id(`more ${String(i)}`),
    status: 'confirmed',
    category: 'http-api',
    literalType: 'web_address',
    label: 'more.invalid',
    maskedValue: 'https://example.invalid/',
    patternId: 'http.baseAddress',
    api: 'HttpClient.BaseAddress',
    location: { filePath: `src/Clients/Client${String(i)}.cs`, line: i + 1, column: 9 },
    workspaceFolder: 0,
    containingType: `Client${String(i)}`,
    containingMember: 'Configure',
    isLocal: false,
    isGitIgnored: false,
  }));
  const first = attributions.find((record) => record.dependencyId === deps[0]?.id);
  for (let from = 0; first && from < more.length; from += 100) {
    attributions.push({ ...first, findingIds: more.slice(from, from + 100).map((f) => f.id) });
  }
  return {
    reset: true,
    applications: apps,
    reviewProjects: [],
    dependencies: deps,
    attributions,
    unassigned,
    findings,
    sourceFindings: more,
    diagnostics: [],
    folderNames: ['generated'],
  };
}

/** The colours VS Code's dark theme would give the Webview. */
const THEME = `:root {
  --vscode-font-family: 'Segoe UI', sans-serif; --vscode-font-size: 13px;
  --vscode-foreground: #cccccc; --vscode-descriptionForeground: #9d9d9d;
  --vscode-editor-background: #1f1f1f; --vscode-editorWidget-background: #252526;
  --vscode-widget-border: #454545; --vscode-button-background: #0078d4;
  --vscode-button-foreground: #ffffff; --vscode-button-secondaryBackground: #313131;
  --vscode-button-secondaryForeground: #cccccc; --vscode-charts-blue: #3794ff;
  --vscode-charts-purple: #b180d7; --vscode-charts-orange: #d18616;
  --vscode-charts-red: #f14c4c; --vscode-charts-green: #89d185;
  --vscode-focusBorder: #0078d4;
}
body { background: var(--vscode-editor-background); }`;

const STUB = `
window.__violations = [];
window.__warnings = [];
const warn = console.warn;
console.warn = (...args) => { window.__warnings.push(args.join(' ')); warn(...args); };
window.addEventListener('error', (e) => window.__warnings.push(String(e.message)));
document.addEventListener('securitypolicyviolation', (e) => window.__violations.push(e.violatedDirective));
window.acquireVsCodeApi = () => ({ postMessage() {}, getState() {}, setState() {} });
`;

function serve(show: Size | undefined): Promise<{ server: Server; url: string }> {
  const nonce = randomBytes(24).toString('base64url');
  const server = createServer((request, response) => {
    const origin = `http://${request.headers.host ?? ''}`;
    const send = (type: string, body: string | Buffer): void => {
      response.writeHead(200, {
        'content-type': type,
        'content-security-policy': buildContentSecurityPolicy(origin, nonce),
      });
      response.end(body);
    };
    const file = async (name: string, type: string): Promise<void> => {
      send(type, await readFile(path.join(DIST, name)));
    };
    switch (request.url) {
      case '/':
        send(
          'text/html; charset=utf-8',
          `<!DOCTYPE html><html lang="en"><head><meta charset="UTF-8">
<link rel="stylesheet" href="/main.css"><link rel="stylesheet" href="/theme.css">
<title>OutboundLens graph</title></head><body><div id="root"></div>
<script nonce="${nonce}" src="/stub.js"></script>
<script type="module" nonce="${nonce}" src="/main.js"></script>
${show ? `<script type="module" nonce="${nonce}" src="/show.js"></script>` : ''}
</body></html>`,
        );
        return;
      case '/main.js':
        void file('main.js', 'text/javascript');
        return;
      case '/main.css':
        void file('main.css', 'text/css');
        return;
      case '/theme.css':
        send('text/css', THEME);
        return;
      case '/stub.js':
        send('text/javascript', STUB);
        return;
      case '/show.js':
        send('text/javascript', `setTimeout(() => { ${deliver(show ?? SHOWN)} }, 200);`);
        return;
      default:
        response.writeHead(404).end();
    }
  });
  return new Promise((resolve) => {
    server.listen(0, '127.0.0.1', () => {
      const address = server.address();
      const port = typeof address === 'object' && address ? address.port : 0;
      resolve({ server, url: `http://127.0.0.1:${String(port)}/` });
    });
  });
}

/** Characters that JSON leaves alone but that can change the meaning of code around them. */
const ESCAPED: Record<string, string> = {
  '<': '\\u003C',
  '>': '\\u003E',
  '/': '\\u002F',
  '\u2028': '\\u2028',
  '\u2029': '\\u2029',
};

/** A value written out so that it can be put into page code. */
function literal(value: unknown): string {
  return JSON.stringify(value).replace(/[<>/\u2028\u2029]/g, (found) => ESCAPED[found] ?? '');
}

/** Page code that hands the results to the Webview as the extension would. */
function deliver(size: Size): string {
  const message = (type: string, payload: unknown): string =>
    `window.postMessage(${literal({ protocolVersion: '1.8', type, payload })}, '*');`;
  return (
    message('host/scanResults', results(size)) +
    message('host/scanStatus', {
      state: 'complete',
      summary: {
        state: 'complete',
        applicationCount: size.applications,
        configFilesFound: 1,
        sourceFilesFound: 0,
        projectFilesFound: size.applications,
        filesAnalysed: 1,
        filesSkipped: 0,
        filesFailed: 0,
        findingCount: size.dependencies,
        diagnosticCount: 0,
        durationMs: 1,
      },
    })
  );
}

function findBrowser(): string {
  const candidates = [
    process.env.OUTBOUNDLENS_BROWSER,
    'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
    'C:/Program Files/Google/Chrome/Application/chrome.exe',
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    '/usr/bin/chromium',
    '/usr/bin/google-chrome',
  ];
  const found = candidates.find((candidate) => candidate && existsSync(candidate));
  if (!found) throw new Error('No Chromium-based browser found; set OUTBOUNDLENS_BROWSER.');
  return found;
}

function launch(profile: string, args: string[]): ChildProcess {
  return spawn(
    findBrowser(),
    [
      `--user-data-dir=${profile}`,
      '--no-first-run',
      '--no-default-browser-check',
      // From an elevated terminal, Edge otherwise starts itself again and the process started here
      // ends at once, taking the server with it.
      '--do-not-de-elevate',
      '--edge-skip-compat-layer-relaunch',
      // A throwaway profile has nothing to sync.
      '--disable-sync',
      `--window-size=${String(WINDOW.width)},${String(WINDOW.height)}`,
      ...args,
    ],
    { stdio: 'ignore' },
  );
}

/** A connection to the browser's debugging protocol, for the one page it has open. */
class Browser {
  private nextId = 0;
  private readonly waiting = new Map<number, (message: Reply) => void>();
  private session = '';
  private readonly socket: WebSocket;

  private constructor(socket: WebSocket) {
    this.socket = socket;
    socket.addEventListener('message', (event) => {
      const message = JSON.parse(String(event.data)) as Reply;
      if (message.id === undefined) return;
      const answer = this.waiting.get(message.id);
      this.waiting.delete(message.id);
      if (typeof answer === 'function') answer(message);
    });
  }

  static async connect(profile: string): Promise<Browser> {
    const portFile = path.join(profile, 'DevToolsActivePort');
    for (let attempt = 0; attempt < 100 && !existsSync(portFile); attempt++) await sleep(100);
    await sleep(100);
    const [port, route] = (await readFile(portFile, 'utf8')).trim().split('\n');
    const socket = new WebSocket(`ws://127.0.0.1:${port ?? ''}${route ?? ''}`);
    await new Promise((resolve, reject) => {
      socket.addEventListener('open', resolve);
      socket.addEventListener('error', reject);
    });
    const browser = new Browser(socket);
    const { targetInfos } = (await browser.send('Target.getTargets')) as {
      targetInfos: { targetId: string; type: string }[];
    };
    const page = targetInfos.find((target) => target.type === 'page');
    const { sessionId } = (await browser.send('Target.attachToTarget', {
      targetId: page?.targetId,
      flatten: true,
    })) as { sessionId: string };
    browser.session = sessionId;
    return browser;
  }

  send(method: string, params: object = {}): Promise<unknown> {
    const messageId = ++this.nextId;
    return new Promise((resolve, reject) => {
      this.waiting.set(messageId, (reply) => {
        if (reply.error) reject(new Error(`${method}: ${reply.error.message}`));
        else resolve(reply.result);
      });
      this.socket.send(
        JSON.stringify({
          id: messageId,
          method,
          params,
          ...(this.session && !method.startsWith('Browser.') && { sessionId: this.session }),
        }),
      );
    });
  }

  /** Runs code in the page and returns what it resolves to. */
  async run<T>(expression: string): Promise<T> {
    const reply = (await this.send('Runtime.evaluate', {
      expression,
      awaitPromise: true,
      returnByValue: true,
    })) as {
      result: { value: T };
      exceptionDetails?: { text: string; exception?: { description?: string } };
    };
    if (reply.exceptionDetails) {
      const { text, exception } = reply.exceptionDetails;
      throw new Error(exception?.description ?? text);
    }
    return reply.result.value;
  }

  async close(): Promise<void> {
    await this.send('Browser.close').catch(() => undefined);
    this.socket.close();
  }
}

interface Reply {
  id?: number;
  result?: unknown;
  error?: { message: string };
}

/** Resolves once what has changed has been painted. */
const PAINTED = 'new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)))';

const VIEWPORT = "document.querySelector('.react-flow__viewport')?.style.transform";

async function timed(browser: Browser, act: () => Promise<void>, state: string): Promise<number> {
  const before = await browser.run<string>(`String(${state})`);
  const start = performance.now();
  await act();
  await browser.run(`${PAINTED}.then(() => true)`);
  const elapsed = performance.now() - start;
  const after = await browser.run<string>(`String(${state})`);
  if (before === after) throw new Error(`Nothing changed: ${state} stayed ${before}`);
  return elapsed;
}

const mouse = async (browser: Browser, type: string, x: number, y: number, extra = {}) => {
  await browser.send('Input.dispatchMouseEvent', {
    type,
    x,
    y,
    button: 'left',
    clickCount: 1,
    ...extra,
  });
};

const median = (values: number[]): number =>
  [...values].sort((a, b) => a - b)[Math.floor(values.length / 2)] ?? 0;
const worst = (values: number[]): number => Math.max(...values);
const ms = (value: number): string => `${String(Math.round(value))} ms`;

/** Whether dragging a node with the mouse moves it and leaves it where it was dropped. */
async function drags(browser: Browser): Promise<boolean> {
  await browser.run(
    "[...document.querySelectorAll('button')].find((b) => b.textContent === 'Fit to view').click()",
  );
  await sleep(500);
  const node = "document.querySelector('.react-flow__node-application')";
  const from = await browser.run<{ x: number; y: number; at: string }>(`(() => {
    const r = ${node}.getBoundingClientRect();
    return { x: r.x + r.width / 2, y: r.y + r.height / 2, at: ${node}.style.transform };
  })()`);
  await mouse(browser, 'mousePressed', from.x, from.y);
  for (let step = 1; step <= 5; step++) {
    await mouse(browser, 'mouseMoved', from.x - step * 12, from.y + step * 4, { buttons: 1 });
    await browser.run(`${PAINTED}.then(() => true)`);
  }
  await mouse(browser, 'mouseReleased', from.x - 60, from.y + 20);
  await sleep(300);
  return (await browser.run<string>(`${node}.style.transform`)) !== from.at;
}

async function measure(browser: Browser, url: string, size: Size): Promise<void> {
  await browser.send('Page.navigate', { url });
  await sleep(500);
  const nodes = size.applications + size.dependencies;
  const appearance = await browser.run<number>(`new Promise((done, fail) => {
    const start = performance.now();
    ${deliver(size)}
    const check = () => {
      if (document.querySelectorAll('.react-flow__node').length === ${String(nodes)}
        && document.querySelectorAll('.react-flow__edge').length === ${String(size.lines)}) {
        ${PAINTED}.then(() => done(performance.now() - start));
      } else if (performance.now() - start > 20000) {
        const count = (selector) => document.querySelectorAll(selector).length;
        fail(new Error('The graph did not appear: ' + count('.react-flow__node') + ' nodes, '
          + count('.react-flow__edge') + ' lines. Warnings: ' + window.__warnings.join('; ')
          + ' Page: ' + document.body.innerText.slice(0, 200)));
      }
      else requestAnimationFrame(check);
    };
    check();
  })`);
  await sleep(1000);
  // Respond with the whole graph on screen, which is the most there can be to redraw.
  await browser.run(
    "[...document.querySelectorAll('button')].find((b) => b.textContent === 'Fit to view').click()",
  );
  await sleep(500);
  await browser.run("document.querySelector('.graph-canvas').scrollIntoView()");
  await sleep(200);

  const canvas = () =>
    browser.run<{ x: number; y: number; width: number; height: number }>(
      "JSON.parse(JSON.stringify(document.querySelector('.graph-canvas').getBoundingClientRect()))",
    );

  const select: number[] = [];
  for (let i = 0; i < REPEATS; i++) {
    const target = await browser.run<{ x: number; y: number }>(`(() => {
      const nodes = [...document.querySelectorAll('.react-flow__node')]
        .filter((n) => !n.classList.contains('selected'));
      const area = document.querySelector('.graph-canvas').getBoundingClientRect();
      const visible = nodes.filter((n) => {
        const r = n.getBoundingClientRect();
        return r.top > area.top && r.bottom < area.bottom && r.left > area.left && r.right < area.right;
      });
      const r = visible[${String(i * 7)} % visible.length].getBoundingClientRect();
      return { x: r.x + r.width / 2, y: r.y + r.height / 2 };
    })()`);
    select.push(
      await timed(
        browser,
        async () => {
          await mouse(browser, 'mousePressed', target.x, target.y);
          await mouse(browser, 'mouseReleased', target.x, target.y);
        },
        "document.querySelector('.react-flow__node.selected')?.dataset.id",
      ),
    );
  }

  // Selecting a dependency opens the inspector beside the graph, which makes the graph narrower.
  await sleep(300);
  const box = await canvas();
  /** A point on the background, away from the nodes, with room to drag from. */
  const background = () =>
    browser.run<{ x: number; y: number }>(`(() => {
      const r = document.querySelector('.graph-canvas').getBoundingClientRect();
      for (let y = r.top + 20; y < r.bottom - 60; y += 10) {
        for (let x = r.right - 20; x > r.left + 80; x -= 20) {
          if (document.elementFromPoint(x, y)?.classList.contains('react-flow__pane')) return { x, y };
        }
      }
      throw new Error('No empty background to drag');
    })()`);

  const zoom: number[] = [];
  const pan: number[] = [];
  for (let i = 0; i < REPEATS; i++) {
    zoom.push(
      await timed(
        browser,
        () =>
          mouse(browser, 'mouseWheel', box.x + box.width / 2, box.y + box.height / 2, {
            deltaX: 0,
            deltaY: i % 2 === 0 ? -120 : 120,
          }),
        VIEWPORT,
      ),
    );
    await sleep(200);
    // Zooming moves the nodes, so look again.
    const empty = await background();
    await mouse(browser, 'mousePressed', empty.x, empty.y);
    pan.push(
      await timed(
        browser,
        () => mouse(browser, 'mouseMoved', empty.x - 60, empty.y + 40, { buttons: 1 }),
        VIEWPORT,
      ),
    );
    await mouse(browser, 'mouseReleased', empty.x - 60, empty.y + 40);
    await sleep(200);
  }

  const dragged = await drags(browser);
  const violations = await browser.run<string[]>('window.__violations');
  console.log(`\n${size.name} (${String(nodes)} nodes, ${String(size.lines)} lines)`);
  console.log(`  appeared in   ${ms(appearance)}`);
  for (const [label, values] of [
    ['select', select],
    ['zoom', zoom],
    ['pan', pan],
  ] as const) {
    if (values.length === 0) continue;
    console.log(`  ${label.padEnd(13)} median ${ms(median(values))}, worst ${ms(worst(values))}`);
  }
  console.log(`  dragging moves a node: ${dragged ? 'yes' : 'NO'}`);
  console.log(`  content security policy violations: ${String(violations.length)}`);
  if (violations.length > 0) console.log(`  ${[...new Set(violations)].join(', ')}`);
}

/** From clicking a dependency to the inspector having painted all of its evidence. */
async function measureInspector(browser: Browser, url: string, size: Size): Promise<void> {
  const evidence = size.evidence ?? 1;
  await browser.send('Page.navigate', { url });
  await sleep(500);
  await browser.run(`${deliver(size)} true`);
  await sleep(1500);
  const node = `document.querySelector('.react-flow__node[data-id="${id('dependency 0')}"]')`;
  const times: number[] = [];
  for (let i = 0; i < REPEATS; i++) {
    await browser.run(
      "[...document.querySelectorAll('button')].find((b) => b.textContent === 'Fit to view').click()",
    );
    await sleep(500);
    await browser.run("document.querySelector('.graph-canvas').scrollIntoView()");
    await sleep(300);
    const at = await browser.run<{ x: number; y: number }>(`(() => {
      const r = ${node}.getBoundingClientRect();
      return { x: r.x + r.width / 2, y: r.y + r.height / 2 };
    })()`);
    const start = performance.now();
    await mouse(browser, 'mousePressed', at.x, at.y);
    await mouse(browser, 'mouseReleased', at.x, at.y);
    await browser.run(`new Promise((done, fail) => {
      const since = performance.now();
      const check = () => {
        const shown = document.querySelectorAll('.graph-inspector li[data-finding-id]').length;
        if (shown === ${String(evidence)}) ${PAINTED}.then(() => done(true));
        else if (performance.now() - since > 20000) fail(new Error('Shown: ' + shown));
        else requestAnimationFrame(check);
      };
      check();
    })`);
    times.push(performance.now() - start);
    await browser.run(
      "[...document.querySelectorAll('.graph-inspector button')].find((b) => b.textContent === 'Close').click()",
    );
    await sleep(500);
  }
  console.log(`\n${size.name} (200 nodes)`);
  console.log(`  shown         median ${ms(median(times))}, worst ${ms(worst(times))}`);
  const violations = await browser.run<string[]>('window.__violations');
  console.log(`  content security policy violations: ${String(violations.length)}`);
}

/** From a category change, and from each typed character, to the graph having been drawn. */
async function measureFilters(browser: Browser, url: string, size: Size): Promise<void> {
  const nodes = size.applications + size.dependencies;
  await browser.send('Page.navigate', { url });
  await sleep(500);
  await browser.run(`${deliver(size)} true`);
  await sleep(2500);
  const count = "document.querySelectorAll('.react-flow__node').length";
  if ((await browser.run<number>(count)) !== nodes) throw new Error('The graph did not appear.');
  await browser.run("document.querySelector('.filter-bar').scrollIntoView()");
  await sleep(300);

  const category: number[] = [];
  for (let i = 0; i < REPEATS; i++) {
    const toggle = (): Promise<void> =>
      browser.run(`(() => {
        [...document.querySelectorAll('.filter-categories input')][${String(i % 5)}].click();
      })()`);
    category.push(await timed(browser, toggle, count));
    // Back to everything, so that each change is made from the same point.
    await browser.run("[...document.querySelectorAll('.filter-reset')][0].click()");
    await sleep(300);
  }

  const typed: number[] = [];
  const text = 'billing-1';
  await browser.run("document.querySelector('.filter-search').focus()");
  for (const character of text) {
    const start = performance.now();
    await browser.send('Input.insertText', { text: character });
    await browser.run(`${PAINTED}.then(() => true)`);
    typed.push(performance.now() - start);
  }
  const left = await browser.run<number>(count);
  if (left >= nodes) throw new Error('The search did not narrow the graph.');
  await browser.run("[...document.querySelectorAll('.filter-reset')][0].click()");
  const violations = await browser.run<string[]>('window.__violations');

  console.log(`\nfilters, ${size.name} (${String(nodes)} nodes)`);
  console.log(`  category      median ${ms(median(category))}, worst ${ms(worst(category))}`);
  console.log(`  typed char    median ${ms(median(typed))}, worst ${ms(worst(typed))}`);
  console.log(`  content security policy violations: ${String(violations.length)}`);
}

async function picture(browser: Browser, url: string, file: string): Promise<void> {
  await browser.send('Page.navigate', { url });
  await sleep(500);
  await browser.run(`${deliver(SHOWN)} true`);
  await sleep(1000);
  await browser.run("document.querySelector('.graph-canvas').scrollIntoView()");
  await sleep(500);
  const { data } = (await browser.send('Page.captureScreenshot')) as { data: string };
  await writeFile(file, Buffer.from(data, 'base64'));
  console.log(`Saved ${file}`);
}

async function main(): Promise<void> {
  if (!existsSync(path.join(DIST, 'main.js'))) throw new Error('Run `npm run build` first.');
  const show = process.argv.includes('--show');
  const flag = process.argv.indexOf('--screenshot');
  const screenshot = flag < 0 ? undefined : process.argv[flag + 1];
  const { server, url } = await serve(show ? SHOWN : undefined);
  const profile = await mkdtemp(path.join(tmpdir(), 'outboundlens-measure-'));
  try {
    if (show) {
      console.log('Opening a graph of 3 applications and 30 dependencies.');
      console.log('Close the browser window when you have finished.');
      const child = launch(profile, [`--app=${url}`]);
      await new Promise((resolve) => child.once('exit', resolve));
      return;
    }
    launch(profile, ['--headless=new', '--remote-debugging-port=0', 'about:blank']);
    const browser = await Browser.connect(profile);
    try {
      await browser.send('Emulation.setDeviceMetricsOverride', {
        ...WINDOW,
        deviceScaleFactor: 1,
        mobile: false,
      });
      const { product } = (await browser.send('Browser.getVersion')) as { product: string };
      const cpu = cpus();
      console.log(`${platform()} ${release()}, ${cpu[0]?.model.trim() ?? 'unknown CPU'}`);
      console.log(
        `${String(cpu.length)} logical processors, ${String(Math.round(totalmem() / 2 ** 30))} GB`,
      );
      console.log(`${product}, node ${process.version}`);
      if (screenshot !== undefined) {
        await picture(browser, url, screenshot);
        return;
      }
      for (const size of SIZES) await measure(browser, url, size);
      for (const size of INSPECTED) await measureInspector(browser, url, size);
      for (const size of SIZES) await measureFilters(browser, url, size);
    } finally {
      await browser.close();
    }
  } finally {
    server.close();
    // The browser may hold its files for a moment after closing.
    await sleep(1000);
    await rm(profile, { recursive: true, force: true, maxRetries: 5 }).catch(() => undefined);
  }
}

await main();
