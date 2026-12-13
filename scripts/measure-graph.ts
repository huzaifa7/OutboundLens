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
 *   node scripts/measure-graph.ts --hostile   push the hostile corpus through every view under the
 *                                             real policy and fail on a violation, a script that ran
 *                                             or an element the product did not draw (Feature 9)
 *   node scripts/measure-graph.ts --perf      hold the small, medium and large sizes to the limits of
 *                                             spec SC-007 to SC-009, measure the 5,000-dependency size,
 *                                             print the table and fail on a figure over its limit
 *   node scripts/measure-graph.ts --check     --perf, then --themes: every check of Feature 9
 *   node scripts/measure-graph.ts --themes --theme=dark   the same for one theme
 *   node scripts/measure-graph.ts --themes    check contrast, focus marks, reflow at 320 px and 200% text,
 *                                             forced colours and the hostile corpus in the four themes
 *                                             of tests/fixtures/themes, and fail on any problem (Feature 9)
 *
 * Set OUTBOUNDLENS_BROWSER to the browser's path if it is not found.
 */
import { spawn, type ChildProcess } from 'node:child_process';
import { createHash, randomBytes, randomInt } from 'node:crypto';
import { build } from 'esbuild';
import { existsSync } from 'node:fs';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { createServer, type Server } from 'node:http';
import { cpus, platform, release, tmpdir, totalmem } from 'node:os';
import path from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { pathToFileURL } from 'node:url';
import {
  contrastRatio,
  flatten,
  isLargeText,
  parseColour,
  REQUIRED,
  type Colour,
} from './lib/contrast.ts';
import {
  describeBreach,
  exceeded,
  LIMITS,
  missing,
  worstOf,
  type Figure,
  type Measure,
  type SizeName,
} from './lib/perf-check.ts';

const ROOT = path.resolve(import.meta.dirname, '..');
const DIST = path.join(ROOT, 'src/extension/dist/webview');
const WINDOW = { width: 1400, height: 900 };
const REPEATS = 5;

// The extension's own policy, loaded by path because the extension is a separate TypeScript project.
const { buildContentSecurityPolicy } = (await import(
  pathToFileURL(path.join(ROOT, 'src/extension/src/panel/csp.ts')).href
)) as { buildContentSecurityPolicy: (cspSource: string, nonce: string) => string };

// The check both sides run on a message (spec FR-022), loaded by path like the policy above.
const { validateWebviewMessage } = (await import(
  pathToFileURL(path.join(ROOT, 'src/contracts/src/index.ts')).href
)) as { validateWebviewMessage: (message: unknown) => boolean };

/** The same check, bundled for the page, so that it is timed in the browser the panel runs in. */
const VALIDATE_BUNDLE =
  (
    await build({
      stdin: {
        contents: `import { validateWebviewMessage } from ${JSON.stringify(path.join(ROOT, 'src/contracts/src/index.ts'))}; window.__validate = validateWebviewMessage;`,
        resolveDir: ROOT,
        loader: 'ts',
      },
      bundle: true,
      format: 'iife',
      write: false,
      platform: 'browser',
    })
  ).outputFiles[0]?.text ?? '';

interface Size {
  name: string;
  applications: number;
  dependencies: number;
  lines: number;
  /** How many pieces of evidence the first dependency has, if more than one. */
  evidence?: number;
  /** Which reference size this is, for the figures held to a limit (spec SC-007 to SC-009). */
  tier?: SizeName;
}

const SIZES: Size[] = [
  { name: '200 nodes, 300 lines', applications: 20, dependencies: 180, lines: 300 },
  { name: '1,000 dependencies', applications: 20, dependencies: 1000, lines: 1000 },
];
/** The three reference sizes of spec SC-007 to SC-009, and the stress size of FR-023. */
const SMALL: Size = { name: 'small', applications: 3, dependencies: 17, lines: 20, tier: 'small' };
const MEDIUM: Size = { ...(SIZES[0] as Size), name: 'medium', tier: 'medium' };
const LARGE: Size = { ...(SIZES[1] as Size), name: 'large', tier: 'large' };
const STRESS: Size = {
  name: 'stress, 5,000 dependencies',
  applications: 50,
  dependencies: 5000,
  lines: 5000,
  tier: 'stress-5000',
};
const TIERS: Size[] = [SMALL, MEDIUM, LARGE];

/** Every figure gathered for the performance table. */
const figures: Figure[] = [];
const record = (size: Size, measure: Measure, runs: number[]): void => {
  if (size.tier !== undefined) figures.push({ size: size.tier, measure, runs });
};
/** What was seen on the stress run that a number does not say. */
const stressNotes: string[] = [];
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
  // The first dependency, which the inspector is measured on, keeps one application, so each piece
  // of its evidence is listed once and the count the check waits for does not depend on chance.
  const from = 1;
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

/** The theme sheet the page is served; the theme runs swap it. */
let themeCss = '';

const STUB = `
window.__violations = [];
window.__warnings = [];
const warn = console.warn;
console.warn = (...args) => { window.__warnings.push(args.join(' ')); warn(...args); };
window.addEventListener('error', (e) => window.__warnings.push(String(e.message)));
document.addEventListener('securitypolicyviolation', (e) => window.__violations.push(e.violatedDirective));
window.__longTasks = [];
try { new PerformanceObserver((list) => { for (const e of list.getEntries()) window.__longTasks.push(e.duration); }).observe({ type: 'longtask' }); } catch {}
window.__watch = (limit) => new Promise((resolve) => {
  const start = performance.now();
  let last = start, longest = 0, said = null, cleared = null;
  const frame = (now) => {
    longest = Math.max(longest, now - last);
    last = now;
    const line = document.querySelector('.graph-busy');
    const on = Boolean(line && line.textContent);
    if (on && said === null) said = Math.max(0, now - start);
    if (said !== null && !on && cleared === null) cleared = now - start;
    if (cleared !== null || now - start > limit) resolve({ said, cleared, longest });
    else requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
});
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
<script nonce="${nonce}" src="/validate.js"></script>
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
        send('text/css', themeCss === '' ? THEME : themeCss);
        return;
      case '/validate.js':
        send('text/javascript', VALIDATE_BUNDLE);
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

/** Page code that posts one message to the Webview as the extension would. */
function post(type: string, payload: unknown): string {
  return `window.postMessage(${literal({ protocolVersion: '1.8', type, payload })}, '*');`;
}

/** Page code that hands the results to the Webview as the extension would. */
function deliver(size: Size, payload: unknown = results(size)): string {
  const message = post;
  return (
    message('host/scanResults', payload) +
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

export function findBrowser(): string {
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

/** What the colour and focus checks need of a page: to be told something and to be asked something. */
export interface Driver {
  send(method: string, params?: object): Promise<unknown>;
  run<T>(expression: string): Promise<T>;
}

/** A connection to the browser's debugging protocol, for the one page it has open. */
class Browser implements Driver {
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
      // A call that is never answered would otherwise leave the run waiting for ever.
      const timer = setTimeout(() => {
        this.waiting.delete(messageId);
        reject(new Error(`${method}: no answer from the browser in 60 s`));
      }, 60_000);
      this.waiting.set(messageId, (reply) => {
        clearTimeout(timer);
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
// Painted means drawn, not only started: a large graph says it is drawing (finding H-008), and a
// figure taken at that first frame would flatter the panel.
const PAINTED = `new Promise((done) => {
  const still = () => {
    const busy = document.querySelector('.graph-busy');
    if (busy && busy.textContent) requestAnimationFrame(still);
    else done(true);
  };
  requestAnimationFrame(() => requestAnimationFrame(still));
})`;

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

/** From the results arriving to the whole graph having been painted, on a freshly opened page. */
async function appearOnce(browser: Browser, url: string, size: Size): Promise<number> {
  await browser.send('Page.navigate', { url });
  await sleep(500);
  const nodes = size.applications + size.dependencies;
  // The stress size is given far longer: it is measured, not held to a time (spec FR-023).
  const patience = size.tier === 'stress-5000' ? 240_000 : 20_000;
  return browser.run<number>(`new Promise((done, fail) => {
    const start = performance.now();
    ${deliver(size)}
    const check = () => {
      if (document.querySelectorAll('.react-flow__node').length === ${String(nodes)}
        && document.querySelectorAll('.react-flow__edge').length === ${String(size.lines)}) {
        ${PAINTED}.then(() => done(performance.now() - start));
      } else if (performance.now() - start > ${String(patience)}) {
        const count = (selector) => document.querySelectorAll(selector).length;
        fail(new Error('The graph did not appear: ' + count('.react-flow__node') + ' nodes, '
          + count('.react-flow__edge') + ' lines. Warnings: ' + window.__warnings.join('; ')
          + ' Page: ' + document.body.innerText.slice(0, 200)));
      }
      else setTimeout(check, 50);
    };
    check();
  })`);
}

async function measure(browser: Browser, url: string, size: Size): Promise<void> {
  const nodes = size.applications + size.dependencies;
  // The worst of the repeated runs is what a limit is held against (spec SC-009).
  const repeats = size.tier === undefined || size.tier === 'stress-5000' ? 1 : REPEATS;
  const appearances: number[] = [];
  for (let run = 0; run < repeats; run++) appearances.push(await appearOnce(browser, url, size));
  record(size, 'drawn', appearances);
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
  console.log(`  appeared in   median ${ms(median(appearances))}, worst ${ms(worst(appearances))}`);
  for (const [label, values] of [
    ['select', select],
    ['zoom', zoom],
    ['pan', pan],
  ] as const) {
    if (values.length === 0) continue;
    record(size, label, values);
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
  record(size, 'inspect', times);
  console.log(`\n${size.name} (${String(size.applications + size.dependencies)} nodes)`);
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

  record(size, 'filter', category);
  record(size, 'search', typed);
  console.log(`\nfilters, ${size.name} (${String(nodes)} nodes)`);
  console.log(`  category      median ${ms(median(category))}, worst ${ms(worst(category))}`);
  console.log(`  typed char    median ${ms(median(typed))}, worst ${ms(worst(typed))}`);
  console.log(`  content security policy violations: ${String(violations.length)}`);
}

/** The hostile corpus and the results built from it (Feature 9, tests/security). */
interface HostileModules {
  corpus: { name: string; value: string }[];
  resultsFrom: (entry: { name: string; value: string }, form: 'hostile' | 'benign') => unknown;
  flag: string;
}

async function loadHostile(): Promise<HostileModules> {
  const load = (file: string): Promise<Record<string, unknown>> =>
    import(pathToFileURL(path.join(ROOT, 'tests/security', file)).href) as Promise<
      Record<string, unknown>
    >;
  const corpus = await load('hostile-corpus.ts');
  const generated = await load('generated-results.ts');
  return {
    corpus: corpus['HOSTILE_CORPUS'] as HostileModules['corpus'],
    resultsFrom: generated['resultsFrom'] as HostileModules['resultsFrom'],
    flag: corpus['RAN_FLAG'] as string,
  };
}

/** The element tree without text or attribute values, as the Webview tests compute it. */
const SKELETON = `(() => {
  const walk = (e) => {
    let kids = '';
    for (const c of e.childNodes) {
      if (c.nodeType === 1) kids += walk(c);
      else if (c.nodeType === 3 && c.textContent.trim() !== '') kids += '#';
    }
    return '<' + e.tagName.toLowerCase() + ' ' + e.getAttributeNames().sort().join(',') + '>' + kids + '</>';
  };
  return walk(document.body);
})()`;

const HOSTILE_VIEWS = [
  'graph',
  'inspector',
  'inspector-unattributed',
  'list',
  'status-failed',
  'notice-out-of-date',
] as const;

/** Shows each view of the panel for these results and returns the element tree of each. */
async function showEveryView(
  browser: Browser,
  url: string,
  results: {
    applications: unknown[];
    dependencies: { id: string }[];
    diagnostics: { message: string }[];
  },
  search: string,
  bodyClass = '',
): Promise<{
  trees: Record<string, string>;
  violations: string[];
  ran: unknown;
  warnings: string[];
}> {
  await browser.send('Page.navigate', { url });
  await sleep(500);
  if (bodyClass !== '') await browser.run(`document.body.className = ${literal(bodyClass)}; true`);
  const settle = async (): Promise<void> => {
    await browser.run(`${PAINTED}.then(() => true)`);
    await sleep(150);
  };
  const trees: Record<string, string> = {};
  const capture = async (view: string): Promise<void> => {
    await settle();
    trees[view] = await browser.run<string>(SKELETON);
  };
  const click = async (selector: string): Promise<unknown> => {
    for (let attempt = 0; attempt < 150; attempt++) {
      const found = await browser.run<boolean>(
        `document.querySelector(${literal(selector)}) !== null`,
      );
      if (found) break;
      // A node outside the visible part of the graph is not drawn, so bring the whole graph into view.
      if (attempt % 30 === 10)
        await browser.run(
          "[...document.querySelectorAll('button')].find((b) => b.textContent === 'Fit to view')?.click(); true",
        );
      await sleep(100);
    }
    return browser.run(
      `(() => { const e = document.querySelector(${literal(selector)}); if (!e) throw new Error('No ' + ${literal(selector)}); e.click(); return true; })()`,
    );
  };
  const summary = {
    state: 'complete',
    summary: {
      state: 'complete',
      applicationCount: results.applications.length,
      configFilesFound: 1,
      sourceFilesFound: 0,
      projectFilesFound: 1,
      filesAnalysed: 1,
      filesSkipped: 0,
      filesFailed: 0,
      findingCount: 1,
      diagnosticCount: 0,
      durationMs: 1,
    },
  };
  await browser.run(
    post('host/graphView', {
      view: 'graph',
      moved: [],
      filters: { search: search.slice(0, 500) },
    }) +
      post('host/scanResults', results) +
      post('host/scanStatus', summary) +
      ' true',
  );
  await capture('graph');
  const [first, second] = results.dependencies;
  await click(`.react-flow__node[data-id="${first?.id ?? ''}"]`);
  await capture('inspector');
  // A run that never opened the inspector would pass without having looked at it.
  if (!(await browser.run<boolean>("document.querySelector('.graph-inspector') !== null"))) {
    throw new Error('The inspector did not open.');
  }
  await click(`.react-flow__node[data-id="${second?.id ?? ''}"]`);
  await capture('inspector-unattributed');
  await browser.run(
    "[...document.querySelectorAll('button')].find((b) => b.textContent === 'List')?.click()",
  );
  await capture('list');
  await browser.run(
    `${post('host/scanStatus', {
      state: 'failed',
      diagnostic: {
        code: 'extension.hostile_text',
        severity: 'error',
        message: results.diagnostics[0]?.message ?? 'failed',
        source: 'extension',
      },
    })} true`,
  );
  await capture('status-failed');
  await browser.run(
    `${post('host/scanStatus', { ...summary, outOfDate: true, resultsAt: new Date().toISOString() })} true`,
  );
  await capture('notice-out-of-date');
  return {
    trees,
    violations: await browser.run<string[]>('window.__violations'),
    ran: await browser.run('window.__outboundlensCorpusRan'),
    warnings: await browser.run<string[]>('window.__warnings'),
  };
}

/**
 * Pushes every corpus string, in every field, through every view under the real policy, and the same
 * results with benign words beside them. Fails on a policy violation, on a corpus script that ran, or
 * when the hostile page draws a different set of elements and attributes than the benign one.
 */
async function measureHostile(browser: Browser, url: string, bodyClass = ''): Promise<boolean> {
  const { corpus, resultsFrom, flag } = await loadHostile();
  type Shown = Parameters<typeof showEveryView>[2];
  const problems: Record<string, string[]> = Object.fromEntries(HOSTILE_VIEWS.map((v) => [v, []]));
  let violations = 0;
  for (const entry of corpus) {
    const hostile = await showEveryView(
      browser,
      url,
      resultsFrom(entry, 'hostile') as Shown,
      entry.value,
      bodyClass,
    );
    const benign = await showEveryView(
      browser,
      url,
      resultsFrom(entry, 'benign') as Shown,
      'a'.repeat(Math.min(500, entry.value.length)),
      bodyClass,
    );
    violations += hostile.violations.length;
    if (hostile.ran !== undefined && hostile.ran !== null) {
      for (const view of HOSTILE_VIEWS)
        problems[view]?.push(`${entry.name}: a corpus script ran (${flag})`);
    }
    for (const view of HOSTILE_VIEWS) {
      if (hostile.violations.length > 0)
        problems[view]?.push(`${entry.name}: ${[...new Set(hostile.violations)].join(', ')}`);
      if (hostile.trees[view] !== benign.trees[view]) {
        problems[view]?.push(`${entry.name}: draws different elements from its benign twin`);
      }
    }
  }
  console.log(`\nhostile corpus: ${String(corpus.length)} strings, each in every field`);
  let clean = true;
  for (const view of HOSTILE_VIEWS) {
    const found = problems[view] ?? [];
    clean &&= found.length === 0;
    console.log(`  ${view.padEnd(24)} ${found.length === 0 ? 'ok' : `FAIL ${found.join('; ')}`}`);
  }
  console.log(`  content security policy violations: ${String(violations)}`);
  return clean && violations === 0;
}

// ---------------------------------------------------------------------------------------------
// Themes (Feature 9, spec FR-019 and FR-020, SC-003): contrast, reflow and forced colours in the
// four themes, from the values captured out of a real VS Code (scripts/capture-themes.mjs).
// ---------------------------------------------------------------------------------------------

const THEME_NAMES = ['light', 'dark', 'high-contrast-dark', 'high-contrast-light'] as const;
export type ThemeName = (typeof THEME_NAMES)[number];

/** The class the editor puts on a Webview's body for each theme. */
const BODY_CLASS: Record<ThemeName, string> = {
  light: 'vscode-light',
  dark: 'vscode-dark',
  'high-contrast-dark': 'vscode-high-contrast',
  'high-contrast-light': 'vscode-high-contrast-light',
};

interface ThemeCapture {
  theme: string;
  variables: Record<string, string>;
}

/** The page's theme style sheet for a capture, with the font size scaled for the text-size case. */
async function themeSheet(name: ThemeName, textScale = 1): Promise<string> {
  const capture = JSON.parse(
    await readFile(path.join(ROOT, 'tests', 'fixtures', 'themes', `${name}.json`), 'utf8'),
  ) as ThemeCapture;
  const variables = {
    '--vscode-font-family': "'Segoe UI', sans-serif",
    '--vscode-font-size': `${String(13 * textScale)}px`,
    '--vscode-font-weight': 'normal',
    ...capture.variables,
  };
  const lines = Object.entries(variables).map(([key, value]) => `  ${key}: ${value};`);
  return `:root {\n${lines.join('\n')}\n}\nbody { background: var(--vscode-editor-background); color: var(--vscode-foreground); font-family: var(--vscode-font-family); font-size: var(--vscode-font-size); }`;
}

/** Waits until the graph has drawn nodes, which takes longer the first time a page opens. */
async function graphDrawn(browser: Browser): Promise<void> {
  for (let attempt = 0; attempt < 200; attempt++) {
    if (await browser.run<boolean>("document.querySelector('.react-flow__node') !== null")) {
      await sleep(300);
      return;
    }
    // A message sent before the panel had mounted was missed, so send it again.
    if (attempt % 20 === 19) await browser.run(`${deliver(SHOWN)} true`);
    await sleep(100);
  }
  throw new Error('The graph did not draw any nodes.');
}

/** Page code that lists the visible text, and the colour and the layers of colour behind it. */
export const READ_TEXT = `(() => {
  const layersOf = (element) => {
    const layers = [];
    for (let at = element; at; at = at.parentElement) {
      const c = getComputedStyle(at).backgroundColor;
      if (c && c !== 'rgba(0, 0, 0, 0)' && c !== 'transparent') layers.push(c);
    }
    return layers;
  };
  const describe = (element) => {
    const tag = element.tagName.toLowerCase();
    const id = element.id ? '#' + element.id : '';
    const classes = [...element.classList].slice(0, 3).map((c) => '.' + c).join('');
    return tag + id + classes;
  };
  const found = [];
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  const seen = new Set();
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    if (!node.textContent.trim()) continue;
    const element = node.parentElement;
    if (!element || seen.has(element)) continue;
    seen.add(element);
    if (element.closest('.visually-hidden, [hidden], script, style, .graph-faded')) continue;
    if (element.closest('button:disabled, [aria-disabled="true"]')) continue;
    const style = getComputedStyle(element);
    const box = element.getBoundingClientRect();
    if (style.visibility === 'hidden' || style.display === 'none' || box.width === 0 || box.height === 0) continue;
    found.push({
      where: describe(element),
      text: node.textContent.trim().slice(0, 30),
      color: style.color,
      layers: layersOf(element),
      size: parseFloat(style.fontSize),
      weight: Number(style.fontWeight) || 400,
    });
  }
  return found;
})()`;

/** Page code that lists the marks that carry meaning, each with its colour and what is behind it. */
export const READ_MARKS = `(() => {
  const layersOf = (element) => {
    const layers = [];
    for (let at = element; at; at = at.parentElement) {
      const c = getComputedStyle(at).backgroundColor;
      if (c && c !== 'rgba(0, 0, 0, 0)' && c !== 'transparent') layers.push(c);
    }
    return layers;
  };
  const marks = [];
  const add = (kind, element, colour, behind, extra = {}) =>
    marks.push({ kind, where: element.tagName.toLowerCase() + '.' + [...element.classList].slice(0, 2).join('.'), colour, behind: layersOf(behind), ...extra });
  for (const node of document.querySelectorAll('.graph-node:not(.graph-faded)')) {
    const style = getComputedStyle(node);
    const holder = node.closest('.react-flow__node') ?? node;
    if (holder.classList.contains('graph-faded') || node.closest('.graph-faded')) continue;
    add('node edge', node, style.borderTopColor, node.parentElement, { fill: style.backgroundColor, fillBehind: layersOf(node.parentElement) });
    add('node edge', node, style.borderRightColor, node.parentElement, { fill: style.backgroundColor });
    const kind = node.querySelector('.graph-node-kind');
    if (kind === null && node.className.includes('dependency')) add('category without a word', node, 'none', node);
  }
  for (const line of document.querySelectorAll('.react-flow__edge-path')) {
    const style = getComputedStyle(line);
    if (line.closest('.graph-faded')) continue;
    add('line', line, style.stroke, document.querySelector('.react-flow') ?? document.body);
  }
  for (const field of document.querySelectorAll('.filter-search')) {
    add('field edge', field, getComputedStyle(field).borderTopColor, field.parentElement);
  }
  return marks;
})()`;

/** What the tab key reaches, and the focus mark each stop draws. */
export async function walkFocus(browser: Driver): Promise<
  {
    where: string;
    style: string;
    width: number;
    colour: string;
    behind: string[];
  }[]
> {
  // Start from the title, so that the first tab reaches the first control and, in a real editor,
  // the keys go to the panel and not to the editor around it.
  await browser.run(`(() => {
    document.activeElement?.blur();
    const title = document.querySelector('h1');
    if (title) {
      title.tabIndex = -1;
      title.focus();
      title.removeAttribute('tabindex');
    } else {
      document.body.focus();
    }
    return true;
  })()`);
  const stops: Awaited<ReturnType<typeof walkFocus>> = [];
  const first = new Set<string>();
  for (let step = 0; step < 80; step++) {
    for (const type of ['rawKeyDown', 'keyUp']) {
      await browser.send('Input.dispatchKeyEvent', {
        type,
        key: 'Tab',
        code: 'Tab',
        windowsVirtualKeyCode: 9,
      });
    }
    const stop = await browser.run<{
      id: string;
      where: string;
      style: string;
      width: number;
      colour: string;
      behind: string[];
    } | null>(`(() => {
      const e = document.activeElement;
      if (!e || e === document.body) return null;
      const s = getComputedStyle(e);
      const layers = [];
      for (let at = e.parentElement; at; at = at.parentElement) {
        const c = getComputedStyle(at).backgroundColor;
        if (c && c !== 'rgba(0, 0, 0, 0)' && c !== 'transparent') layers.push(c);
      }
      const all = [...document.querySelectorAll('*')];
      return { id: String(all.indexOf(e)), where: e.tagName.toLowerCase() + '.' + [...e.classList].slice(0, 2).join('.') + ' "' + (e.getAttribute('aria-label') ?? e.textContent.trim().slice(0, 20)) + '"',
        style: s.outlineStyle, width: parseFloat(s.outlineWidth), colour: s.outlineColor, behind: layers };
    })()`);
    if (stop === null) break;
    if (first.has(stop.id)) break;
    first.add(stop.id);
    stops.push(stop);
  }
  return stops;
}

export const rgb = (text: string): Colour => {
  const colour = parseColour(text);
  if (!colour) throw new Error(`Cannot read the colour "${text}"`);
  return colour;
};

/** The colour seen behind an element: its layers laid over the theme's editor background. */
function seenBehind(layers: string[], base: Colour): Colour {
  return flatten(layers.map(rgb), base);
}

/** The thinnest margin seen for each kind of thing in the theme being checked, for the report. */
export const lowest: Record<'text' | 'mark' | 'focus', { margin: number; where: string }> = {
  text: { margin: Infinity, where: '' },
  mark: { margin: Infinity, where: '' },
  focus: { margin: Infinity, where: '' },
};
/** Records a ratio as a multiple of what it needs (1.00 is exactly enough). */
const seenRatio = (kind: keyof typeof lowest, ratio: number, need: number, where: string): void => {
  if (ratio / need < lowest[kind].margin) {
    lowest[kind] = {
      margin: ratio / need,
      where: `${ratio.toFixed(2)} to 1 against ${String(need)}, ${where}`,
    };
  }
};

export interface Problem {
  theme: string;
  what: string;
}

/** Contrast of text, marks and focus in one theme, from the panel's computed styles. */
export async function checkContrast(
  browser: Driver,
  theme: ThemeName,
  base: Colour,
): Promise<Problem[]> {
  const problems: Problem[] = [];
  const fail = (what: string): void => {
    problems.push({ theme, what });
  };
  const views: [string, () => Promise<void>][] = [
    ['graph with the inspector open', () => Promise.resolve()],
    [
      'list',
      async () => {
        await browser.run(
          "[...document.querySelectorAll('button')].find((b) => b.textContent === 'List')?.click()",
        );
      },
    ],
  ];
  for (const [view, show] of views) {
    await show();
    await browser.run(`${PAINTED}.then(() => true)`);
    await sleep(200);
    const text = await browser.run<
      {
        where: string;
        text: string;
        color: string;
        layers: string[];
        size: number;
        weight: number;
      }[]
    >(READ_TEXT);
    if (text.length < 10) fail(`${view}: only ${String(text.length)} pieces of text were found`);
    for (const item of text) {
      const behind = seenBehind(item.layers, base);
      const ratio = contrastRatio(rgb(item.color), behind);
      const need = isLargeText(item.size, item.weight) ? REQUIRED['large-text'] : REQUIRED.text;
      seenRatio('text', ratio, need, item.where);
      if (ratio < need)
        fail(
          `${view}: text "${item.text}" in ${item.where} is ${ratio.toFixed(2)} to 1 (${item.color} on ${hex(behind)}), needs ${String(need)}`,
        );
    }
    const marks = await browser.run<
      {
        kind: string;
        where: string;
        colour: string;
        behind: string[];
        fill?: string;
        fillBehind?: string[];
      }[]
    >(READ_MARKS);
    if (view.startsWith('graph') && marks.filter((m) => m.kind === 'node edge').length === 0)
      fail(`${view}: no graph nodes were found`);
    for (const mark of marks) {
      if (mark.kind === 'category without a word') {
        fail(`${view}: ${mark.where} shows its category by colour alone`);
        continue;
      }
      const behind = seenBehind(mark.behind, base);
      const ratio = contrastRatio(rgb(mark.colour), behind);
      seenRatio('mark', ratio, REQUIRED.mark, mark.where);
      if (ratio >= REQUIRED.mark) continue;
      // A node is also marked by its fill; either one against the canvas is enough.
      if (mark.fill !== undefined && contrastRatio(rgb(mark.fill), behind) >= REQUIRED.mark)
        continue;
      fail(
        `${view}: ${mark.kind} of ${mark.where} is ${ratio.toFixed(2)} to 1 (${mark.colour} on ${hex(behind)}), needs ${String(REQUIRED.mark)}`,
      );
    }
  }
  return problems;
}

const hex = (colour: Colour): string =>
  `#${[colour.r, colour.g, colour.b].map((c) => Math.round(c).toString(16).padStart(2, '0')).join('')}`;

export async function checkFocus(
  browser: Driver,
  theme: ThemeName,
  base: Colour,
): Promise<Problem[]> {
  const problems: Problem[] = [];
  const stops = await walkFocus(browser);
  if (stops.length < 10)
    problems.push({ theme, what: `focus: only ${String(stops.length)} stops` });
  for (const stop of stops) {
    if (stop.style === 'none' || stop.width < 1) {
      problems.push({ theme, what: `focus: ${stop.where} shows no mark when it has focus` });
      continue;
    }
    const ratio = contrastRatio(rgb(stop.colour), seenBehind(stop.behind, base));
    seenRatio('focus', ratio, REQUIRED.mark, stop.where);
    if (ratio < REQUIRED.mark)
      problems.push({
        theme,
        what: `focus: mark of ${stop.where} is ${ratio.toFixed(2)} to 1 (${stop.colour}), needs ${String(REQUIRED.mark)}`,
      });
  }
  return problems;
}

/** Whether anything outside the graph runs past the edge at a narrow width and at double text size. */
async function checkReflow(browser: Browser, url: string, theme: ThemeName): Promise<Problem[]> {
  const problems: Problem[] = [];
  for (const [label, width, scale] of [
    ['320 px wide', 320, 1],
    ['320 px wide, text at 200%', 320, 2],
  ] as const) {
    themeCss = await themeSheet(theme, scale);
    await browser.send('Emulation.setDeviceMetricsOverride', {
      width,
      height: 800,
      deviceScaleFactor: 1,
      mobile: false,
    });
    await browser.send('Page.navigate', { url });
    await sleep(500);
    await browser.run(
      `document.body.className = ${literal(BODY_CLASS[theme])}; ${deliver(SHOWN)} true`,
    );
    await graphDrawn(browser);
    const over = await browser.run<string[]>(`(() => {
      const out = [];
      for (const e of document.body.querySelectorAll('*')) {
        if (e.closest('.react-flow')) continue;
        const r = e.getBoundingClientRect();
        if (r.width === 0 || r.height === 0) continue;
        if (r.right > ${String(width)} + 1 || r.left < -1) out.push(e.tagName.toLowerCase() + '.' + [...e.classList].slice(0, 2).join('.'));
      }
      return [...new Set(out)].slice(0, 6);
    })()`);
    const sideways = await browser.run<number>('document.documentElement.scrollWidth');
    if (over.length > 0)
      problems.push({ theme, what: `reflow, ${label}: runs past the edge: ${over.join(', ')}` });
    if (sideways > width + 1)
      problems.push({
        theme,
        what: `reflow, ${label}: the page scrolls sideways (${String(sideways)} px); caused by: ${await browser.run<string>(`(() => {
          const width = ${String(width)};
          const culprits = [];
          for (const e of document.body.querySelectorAll('*')) {
            const before = e.style.display;
            e.style.display = 'none';
            const fixed = document.documentElement.scrollWidth <= width + 1;
            e.style.display = before;
            if (fixed) culprits.push(e.tagName.toLowerCase() + '.' + [...e.classList].slice(0, 2).join('.') + ' right=' + Math.round(e.getBoundingClientRect().right));
          }
          return culprits.slice(0, 5).join('; ') || 'more than one element';
        })()`)}`,
      });
  }
  await browser.send('Emulation.setDeviceMetricsOverride', {
    ...WINDOW,
    deviceScaleFactor: 1,
    mobile: false,
  });
  themeCss = await themeSheet(theme);
  return problems;
}

/** With the editor's colours replaced by the system's, nodes, lines, selection and legend stay apart. */
async function checkForcedColours(
  browser: Browser,
  url: string,
  theme: ThemeName,
): Promise<Problem[]> {
  const problems: Problem[] = [];
  await browser.send('Emulation.setEmulatedMedia', {
    features: [{ name: 'forced-colors', value: 'active' }],
  });
  try {
    await browser.send('Page.navigate', { url });
    await sleep(500);
    await browser.run(
      `document.body.className = ${literal(BODY_CLASS[theme])}; ${deliver(SHOWN)} true`,
    );
    await graphDrawn(browser);
    await browser.run(
      "document.querySelector('.react-flow__node[data-id]')?.click(); document.querySelector('.react-flow__edge')?.classList.add('graph-line-indirect'); true",
    );
    await sleep(300);
    const read = await browser.run<{
      forced: boolean;
      nodes: number;
      unframed: number;
      shapes: number;
      lines: number;
      unlined: number;
      dashed: number;
      dashes: string;
      selected: number;
      selectedMarked: number;
      legend: number;
      legendWithText: number;
    }>(`(() => {
      document.querySelector('.react-flow__edge')?.classList.add('graph-line-indirect');
      const boxed = (e) => { const s = getComputedStyle(e); return s.borderTopStyle !== 'none' && parseFloat(s.borderTopWidth) >= 1; };
      const nodes = [...document.querySelectorAll('.graph-node')];
      const shapes = new Set(nodes.map((n) => { const s = getComputedStyle(n); return s.borderRadius + '|' + s.borderLeftWidth; }));
      const lines = [...document.querySelectorAll('.react-flow__edge-path')];
      const selected = [...document.querySelectorAll('.react-flow__node.selected .graph-node')];
      const others = nodes.filter((n) => !selected.includes(n));
      const outline = (n) => { const s = getComputedStyle(n); return s.outlineStyle !== 'none' ? parseFloat(s.outlineWidth) : 0; };
      const legend = [...document.querySelectorAll('.graph-legend li')];
      return {
        forced: matchMedia('(forced-colors: active)').matches,
        nodes: nodes.length,
        unframed: nodes.filter((n) => !boxed(n) && outline(n) === 0).length,
        shapes: shapes.size,
        lines: lines.length,
        unlined: lines.filter((l) => { const s = getComputedStyle(l); return s.stroke === 'none' || parseFloat(s.strokeWidth) < 1; }).length,
        dashed: new Set(lines.map((l) => getComputedStyle(l).strokeDasharray)).size,
        dashes: [...new Set(lines.map((l) => getComputedStyle(l).strokeDasharray))].join(' | ') + ' / ' + (document.querySelector('.graph-line-indirect') ? 'indirect present' : 'no indirect class'),
        selected: selected.length,
        selectedMarked: selected.filter((n) => outline(n) > Math.max(0, ...others.map(outline))).length,
        legend: legend.length,
        legendWithText: legend.filter((li) => li.textContent.trim().length > 0).length,
      };
    })()`);
    const bad = (what: string): void => {
      problems.push({ theme, what: `forced colours: ${what}` });
    };
    if (!read.forced) bad('could not turn forced colours on');
    if (read.nodes === 0) bad('no nodes were found');
    if (read.unframed > 0) bad(`${String(read.unframed)} nodes have no border or outline`);
    if (read.shapes < 2) bad('applications and dependencies cannot be told apart by shape');
    if (read.lines === 0) bad('no lines were found');
    if (read.unlined > 0) bad(`${String(read.unlined)} lines are not drawn`);
    if (read.dashed < 2)
      bad(`direct and indirect lines cannot be told apart by line style (${read.dashes})`);
    if (read.selected === 0) bad('no node is selected');
    else if (read.selectedMarked < read.selected)
      bad('the selected node has no mark beyond colour');
    if (read.legend === 0 || read.legendWithText < read.legend)
      bad('the legend has an entry without text');
  } finally {
    await browser.send('Emulation.setEmulatedMedia', { features: [] });
  }
  return problems;
}

/** Contrast, focus marks, reflow, forced colours and the hostile check in each of the four themes. */
async function measureThemes(browser: Browser, url: string): Promise<boolean> {
  const problems: Problem[] = [];
  // `--theme=<name>` runs one theme, to look again at one that failed.
  const only = process.argv.find((arg) => arg.startsWith('--theme='))?.slice('--theme='.length);
  for (const theme of THEME_NAMES) {
    if (only !== undefined && theme !== only) continue;
    themeCss = await themeSheet(theme);
    const capture = JSON.parse(
      await readFile(path.join(ROOT, 'tests', 'fixtures', 'themes', `${theme}.json`), 'utf8'),
    ) as ThemeCapture;
    const base = rgb(capture.variables['--vscode-editor-background'] ?? '#ffffff');
    await browser.send('Page.navigate', { url });
    await sleep(500);
    await browser.run(
      `document.body.className = ${literal(BODY_CLASS[theme])}; ${deliver(SHOWN)} true`,
    );
    await graphDrawn(browser);
    await browser.run("document.querySelector('.react-flow__node[data-id]')?.click(); true");
    await sleep(400);
    const step = async <T>(name: string, run: () => Promise<T>): Promise<T> => {
      console.log(`  ${theme}: ${name}`);
      return run();
    };
    for (const kind of Object.keys(lowest) as (keyof typeof lowest)[])
      lowest[kind] = { margin: Infinity, where: '' };
    const found = [
      ...(await step('focus marks', () => checkFocus(browser, theme, base))),
      ...(await step('contrast', () => checkContrast(browser, theme, base))),
      ...(await step('reflow', () => checkReflow(browser, url, theme))),
      ...(await step('forced colours', () => checkForcedColours(browser, url, theme))),
    ];
    // The hostile corpus, under this theme and the real policy.
    themeCss = await themeSheet(theme);
    const hostileOk = await step('hostile corpus', () =>
      measureHostile(browser, url, BODY_CLASS[theme]),
    );
    for (const [kind, seen] of Object.entries(lowest))
      console.log(
        `  lowest ${kind} contrast: ${seen.where} (x${seen.margin.toFixed(2)} of what is needed)`,
      );
    if (!hostileOk) found.push({ theme, what: 'the hostile check failed (see above)' });
    problems.push(...found);
    console.log(
      `\ntheme ${theme}: ${found.length === 0 ? 'ok' : `${String(found.length)} problems`}`,
    );
    for (const problem of found) console.log(`  FAIL ${problem.what}`);
  }
  themeCss = '';
  return problems.length === 0;
}

/** How long checking the results message takes on each side (spec FR-022, SC-009). */
async function measureChecks(browser: Browser, url: string, size: Size): Promise<void> {
  const message = { protocolVersion: '1.8', type: 'host/scanResults', payload: results(size) };
  const host: number[] = [];
  for (let run = 0; run < REPEATS; run++) {
    const start = performance.now();
    const accepted = validateWebviewMessage(message);
    host.push(performance.now() - start);
    if (!accepted) throw new Error('The extension refused the generated results message.');
  }
  await browser.send('Page.navigate', { url });
  await sleep(500);
  const panel = await browser.run<number[] | null>(`(() => {
    const message = ${literal(message)};
    const times = [];
    for (let run = 0; run < ${String(REPEATS)}; run++) {
      const start = performance.now();
      const accepted = window.__validate(message);
      times.push(performance.now() - start);
      if (!accepted) return null;
    }
    return times;
  })()`);
  if (panel === null) throw new Error('The panel refused the generated results message.');
  record(size, 'check-host', host);
  record(size, 'check-panel', panel);
  console.log(`\nchecking the results message, ${size.name}`);
  console.log(`  extension     median ${ms(median(host))}, worst ${ms(worst(host))}`);
  console.log(`  panel         median ${ms(median(panel))}, worst ${ms(worst(panel))}`);
}

/** The longest stretch the page's main thread was held, and whether it still answers. */
/**
 * How soon the panel says it is busy, and how long the page then goes without a frame (finding
 * H-008). Results arriving and a category change are the two heavy changes that need no pointer.
 */
async function measureBusy(browser: Browser, url: string, size: Size): Promise<boolean> {
  const nodes = size.applications + size.dependencies;
  interface Watched {
    said: number | null;
    cleared: number | null;
    longest: number;
  }
  const watched = async (act: string): Promise<Watched> =>
    browser.run<Watched>(`(() => { const w = window.__watch(60000); ${act}; return w; })()`);

  await browser.send('Page.navigate', { url });
  await sleep(500);
  const arrival = await watched(deliver(size));
  await sleep(500);
  const drawn = await browser.run<number>("document.querySelectorAll('.react-flow__node').length");
  const category = await watched(
    "[...document.querySelectorAll('.filter-categories input')][0].click()",
  );
  const lines: [string, Watched][] = [
    ['results arriving', arrival],
    ['a category change', category],
  ];
  let ok = drawn === nodes;
  console.log(`\nbusy line, ${size.name} (${String(nodes)} nodes)`);
  for (const [what, got] of lines) {
    const said = got.said === null ? 'never' : ms(got.said);
    const done = got.cleared === null ? 'never' : ms(got.cleared);
    console.log(
      `  ${what}: said busy after ${said}, finished after ${done}, longest wait for a frame ${ms(got.longest)}`,
    );
    stressNotes.push(
      `${what}, ${size.name}: the panel said it was busy after ${said}, the drawing finished after ${done}, and the longest wait for a frame was ${ms(got.longest)}`,
    );
    // Saying so must come well before the work ends, or it says nothing to the user.
    if (got.said === null || got.said > 1000) ok = false;
  }
  if (drawn !== nodes)
    console.log(`  the graph did not appear (${String(drawn)} of ${String(nodes)})`);
  return ok;
}

async function noteFreeze(browser: Browser, step: string): Promise<void> {
  const start = performance.now();
  const longest = await browser.run<number>('Math.max(0, ...window.__longTasks)');
  stressNotes.push(
    `${step}: longest main-thread task ${ms(longest)}; the page answered a query in ${ms(performance.now() - start)}`,
  );
}

/** The 5,000-dependency case: measured and recorded, never failed (spec FR-023). */
async function measureStress(browser: Browser, url: string): Promise<void> {
  const steps: [string, () => Promise<void>][] = [
    ['drawing and moving', () => measure(browser, url, STRESS)],
    ['checking the message', () => measureChecks(browser, url, STRESS)],
    ['opening the inspector', () => measureInspector(browser, url, STRESS)],
    ['filtering and searching', () => measureFilters(browser, url, STRESS)],
  ];
  for (const [step, run] of steps) {
    try {
      await run();
      if (step !== 'checking the message') await noteFreeze(browser, step);
    } catch (error) {
      const reason = error instanceof Error ? error.message.split('\n')[0] : String(error);
      stressNotes.push(`${step}: did not complete (${reason ?? ''})`);
      console.log(`  stress, ${step}: did not complete (${reason ?? ''})`);
    }
  }
}

const SIZE_LABEL: Record<SizeName, string> = {
  small: 'small, about 20 nodes',
  medium: 'medium, 200 nodes',
  large: 'large, 1,000 dependencies',
  'stress-5000': 'stress, 5,000 dependencies',
};

/** The table `--perf` prints and `EV/performance.md` records, with where and how it was made. */
function printTable(): void {
  console.log('\n| size | measure | median | worst | limit | result |');
  console.log('| --- | --- | --- | --- | --- | --- |');
  const order: Measure[] = [
    'drawn',
    'select',
    'pan',
    'zoom',
    'filter',
    'search',
    'inspect',
    'check-host',
    'check-panel',
  ];
  for (const size of ['small', 'medium', 'large', 'stress-5000'] as const) {
    for (const measure of order) {
      const found = figures.find((f) => f.size === size && f.measure === measure);
      if (found === undefined) continue;
      const limit = size === 'stress-5000' ? undefined : LIMITS[size][measure];
      const over = limit !== undefined && worstOf(found.runs) > limit;
      const result = limit === undefined ? 'recorded' : over ? 'OVER' : 'ok';
      console.log(
        `| ${SIZE_LABEL[size]} | ${measure} | ${ms(median([...found.runs]))} | ${ms(worstOf(found.runs))} | ${limit === undefined ? 'none' : ms(limit)} | ${result} |`,
      );
    }
  }
  console.log(`\nDate: ${new Date().toISOString().slice(0, 10)}`);
  console.log(
    `Method: the built panel served under the extension's own policy, driven through a headless Chromium-based browser (${String(WINDOW.width)} x ${String(WINDOW.height)}); ${String(REPEATS)} runs of each measure, the worst held against the limit.`,
  );
  for (const note of stressNotes) console.log(`Stress: ${note}`);
}

/** Every reference size and the stress size, held to the limits of spec SC-007 to SC-009. */
async function runPerformance(browser: Browser, url: string): Promise<boolean> {
  figures.length = 0;
  stressNotes.length = 0;
  for (const size of TIERS) {
    await measure(browser, url, size);
    await measureInspector(browser, url, size);
    await measureFilters(browser, url, size);
    await measureChecks(browser, url, size);
  }
  await measureStress(browser, url);
  const said = [await measureBusy(browser, url, LARGE), await measureBusy(browser, url, STRESS)];
  if (said.includes(false)) console.log('FAIL the panel did not say it was busy in time');
  printTable();
  const over = exceeded(figures);
  const absent = missing(figures);
  for (const breach of over) console.log(`FAIL ${describeBreach(breach)}`);
  for (const name of absent) console.log(`FAIL not measured: ${name}`);
  return over.length === 0 && absent.length === 0 && !said.includes(false);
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
      if (process.argv.includes('--perf') || process.argv.includes('--check')) {
        const within = await runPerformance(browser, url);
        const themed = process.argv.includes('--check') ? await measureThemes(browser, url) : true;
        if (!within || !themed) process.exitCode = 1;
        return;
      }
      if (process.argv.includes('--busy')) {
        for (const size of [LARGE, STRESS]) {
          if (!(await measureBusy(browser, url, size))) process.exitCode = 1;
        }
        return;
      }
      if (process.argv.includes('--themes')) {
        if (!(await measureThemes(browser, url))) process.exitCode = 1;
        return;
      }
      if (process.argv.includes('--hostile')) {
        if (!(await measureHostile(browser, url))) process.exitCode = 1;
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

if (import.meta.main) await main();
