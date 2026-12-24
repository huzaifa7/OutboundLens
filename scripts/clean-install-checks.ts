/**
 * The steps of the clean-install check that drive the editor (Feature 10, task T011). Everything runs
 * against the installed package, never the development tree. Run through `clean-install.ts`.
 */
import { createHash } from 'node:crypto';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { mkdir, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import {
  changedFiles,
  homeEnvironment,
  leftoverProcesses,
  type CheckContext,
  type Step,
} from './clean-install.ts';
import {
  click,
  clickButton,
  launch,
  launchWorkbench,
  until,
  type Editor,
  type LaunchOptions,
} from './editor-pass.ts';
import {
  connectionsOf,
  isLocal,
  processHistory,
  processTree,
  repeatUntilSeen,
  watchSystem,
  type Connection,
} from './lib/connections.ts';
import { searchLogs } from './lib/diagnostic-output.ts';
import { listProcesses } from './lib/processes.ts';

const ROOT = path.resolve(import.meta.dirname, '..');
const SAMPLE = path.join(ROOT, 'samples', 'shop-demo');
const HOSTILE = path.join(ROOT, 'tests', 'fixtures', 'hostile');
const RUNTIME_WORDS = ['.NET 10', 'runtime', 'outboundLens.dotnetPath', '/README.md#requirements'];

/** Every file under `folder`, with the checksum of its content. */
function snapshot(folder: string, under = ''): Map<string, string> {
  const found = new Map<string, string>();
  for (const entry of readdirSync(path.join(folder, under), { withFileTypes: true })) {
    const name = path.join(under, entry.name);
    if (entry.isDirectory()) {
      for (const [inner, sum] of snapshot(folder, name)) found.set(inner, sum);
    } else {
      const content = readFileSync(path.join(folder, name));
      found.set(name, createHash('sha256').update(content).digest('hex'));
    }
  }
  return found;
}

/** Keeps the editor's own prompts and second side bar from covering the panel. */
const QUIET = {
  'git.openRepositoryInParentFolders': 'never',
  'workbench.secondarySideBar.defaultVisibility': 'hidden',
};

/**
 * The hosts the editor itself reads from at startup, with or without OutboundLens: its own content
 * host (finding R-008) and, on Linux, the Chromium spell-check dictionary (finding R-011). They are
 * made unresolvable for the editor's own network stack, so that every connection the check then sees
 * is one to explain. The extension host and the analyzer are not affected.
 */
const EDITOR_HOSTS = ['main.vscode-cdn.net', 'redirector.gvt1.com'];
export const EDITOR_ARGS = [
  `--host-resolver-rules=${EDITOR_HOSTS.map((host) => `MAP ${host} ~NOTFOUND`).join(', ')}`,
];

/** Forgets the last session's editors and layout: a restored split would squeeze the panel. */
async function forgetSession(root: string): Promise<void> {
  for (const folder of [
    path.join('data', 'User', 'workspaceStorage'),
    path.join('data', 'Backups'),
  ])
    await rm(path.join(root, folder), { recursive: true, force: true, maxRetries: 8 });
}

/**
 * Watches the connections of every process of the editor that uses `root`, until stopped. The
 * result fails when a connection leaves the machine, and when nothing could be watched.
 */
function watchNetwork(root: string): {
  sawAnalyzer: () => boolean;
  stop: () => Promise<string>;
} {
  const marker = root.toLowerCase();
  const started = Date.now();
  // Connections that leave the machine, and the processes seen: they are matched at the end, so
  // that the connections can be sampled far more often than the processes can be listed.
  const outward = new Map<string, Connection>();
  const seen = processHistory();
  let samples = 0;
  const stopSampling = watchSystem(({ connections, processes }) => {
    samples += 1;
    seen.add(processes);
    for (const connection of connections) {
      const { pid, remote, port } = connection;
      if (!isLocal(remote)) outward.set(`${String(pid)} ${remote}:${String(port)}`, connection);
    }
  });
  const isAnalyzer = (command: string): boolean => command.includes('OutboundLens.Analyzer');
  const sawAnalyzer = (): boolean => seen.all().some((p) => isAnalyzer(p.command));
  const stop = async (): Promise<string> => {
    await stopSampling();
    const processes = seen.all();
    const roots = processes
      .filter((p) => p.pid !== process.pid && p.command.toLowerCase().includes(marker))
      .map((p) => p.pid);
    if (roots.length === 0 || samples === 0)
      throw new Error('No process of the editor was ever watched');
    const tree = processTree(processes, roots);
    const left = connectionsOf([...outward.values()], tree);
    if (left.length > 0) {
      const describe = ({ pid, remote, port }: Connection): string =>
        `${remote}:${String(port)} from ${String(pid)} ${seen.command(pid)?.slice(-120) ?? ''}`;
      throw new Error(left.map(describe).join('; '));
    }
    if (!processes.some((p) => tree.has(p.pid) && isAnalyzer(p.command)))
      throw new Error('The analyzer was never seen, so its connections were not watched');
    const seconds = (Date.now() - started) / 1000;
    return (
      `${String(samples)} samples in ${seconds.toFixed(0)} s (one each ` +
      `${(seconds / samples).toFixed(1)} s), none with a connection that leaves the machine; ` +
      `the editor's own ${EDITOR_HOSTS.join(' and ')} were blocked`
    );
  };
  return { sawAnalyzer, stop };
}

class Steps {
  readonly list: Step[] = [];
  private readonly prefix: string;

  constructor(prefix = '') {
    this.prefix = prefix;
  }

  /** Runs one step and records it; false when it failed. */
  async run(name: string, step: () => Promise<string | undefined>): Promise<boolean> {
    try {
      const detail = await step();
      this.list.push({ name: this.prefix + name, ok: true, ...(detail && { detail }) });
      return true;
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      this.list.push({ name: this.prefix + name, ok: false, detail: message.split('\n')[0] ?? '' });
      return false;
    }
  }
}

const count = (editor: Editor, selector: string): Promise<number> =>
  editor.panel.run<number>(`document.querySelectorAll(${JSON.stringify(selector)}).length`);

async function scan(editor: Editor): Promise<void> {
  await until(editor.panel, "document.querySelector('button') !== null", 'the panel', 60);
  if (!(await clickButton(editor.panel, 'Scan workspace'))) throw new Error('No scan button');
}

async function scanToGraph(editor: Editor): Promise<string> {
  await scan(editor);
  await until(
    editor.panel,
    "document.querySelector('.react-flow__node') !== null",
    'the graph to be drawn',
    90,
  );
  await sleep(1000);
  const applications = await count(editor, '.react-flow__node-application');
  const dependencies = await count(editor, '.react-flow__node-dependency');
  if (applications !== 3) throw new Error(`${String(applications)} applications, expected 3`);
  return `${String(applications)} applications, ${String(dependencies)} dependencies`;
}

/** Opens the first piece of evidence and reads that the editor shows that file and line. */
async function openEvidence(editor: Editor): Promise<string> {
  const selector = '.graph-inspector li[data-finding-id] button[data-open="use"]';
  const label = await editor.panel.run<string>(
    `document.querySelector('${selector}')?.textContent ?? ''`,
  );
  const place = /([^/›\s:]+):(\d+)(?::\d+)?$/.exec(label.trim());
  if (!place) throw new Error(`No evidence link: "${label}"`);
  const [, file = '', line = ''] = place;
  await click(editor.panel, selector);
  const shown = `(() => {
    const tab = document.querySelector('.editor-group-container.active .tab.active .label-name');
    const at = document.querySelector('[id="status.editor.selection"]');
    return (tab?.textContent ?? '') + '|' + (at?.textContent ?? '');
  })()`;
  let seen = '';
  for (let attempt = 0; attempt < 60; attempt += 1) {
    seen = await editor.workbench.run<string>(shown);
    if (seen.startsWith(`${file}|`) && seen.includes(`Ln ${line},`)) return `${file} line ${line}`;
    await sleep(250);
  }
  throw new Error(`Expected ${file} line ${line}, the editor shows ${seen}`);
}

/** Activation, scan, graph, inspector, source evidence, search and filter (spec FR-009). */
async function corePath(
  steps: Steps,
  options: LaunchOptions,
  theme: string,
  /** Given while the connections are watched: the scan is repeated until this is true. */
  sawAnalyzer: () => boolean = () => true,
): Promise<void> {
  let editor: Editor | undefined;
  await steps.run('activation and the open command', async () => {
    await forgetSession(options.profile ?? '');
    editor = await launch(theme, SAMPLE, options);
    return undefined;
  });
  if (!editor) return;
  const running = editor;
  const nodes = (): Promise<number> => count(running, '.react-flow__node');
  const reset = async (): Promise<void> => {
    await running.panel.run("document.querySelector('.filter-reset')?.click(); true");
    await sleep(600);
  };
  try {
    const scanned = await steps.run('scan', async () => {
      const found = await scanToGraph(running);
      await repeatUntilSeen(sawAnalyzer, () => scanToGraph(running));
      return found;
    });
    if (!scanned) return;
    await steps.run('select a node and open the inspector', async () => {
      await click(running.panel, '.react-flow__node-dependency .graph-node');
      await until(
        running.panel,
        "document.querySelector('.graph-inspector') !== null",
        'the inspector',
        20,
      );
      const evidence = await count(running, '.graph-inspector li[data-finding-id]');
      if (evidence < 1) throw new Error('The inspector shows no evidence');
      return `${String(evidence)} pieces of evidence`;
    });
    await steps.run('open source evidence', () => openEvidence(running));
    await steps.run('search', async () => {
      const all = await nodes();
      await click(running.panel, '.filter-search');
      await running.panel.send('Input.insertText', { text: 'payments' });
      await sleep(900);
      const found = await nodes();
      await reset();
      if (found >= all || found === 0)
        throw new Error(`The search showed ${String(found)} of ${String(all)} nodes`);
      return `${String(found)} of ${String(all)} nodes`;
    });
    await steps.run('filter by category', async () => {
      const all = await nodes();
      await running.panel.run("document.querySelector('.filter-categories input')?.click(); true");
      await sleep(700);
      const left = await nodes();
      await reset();
      if (left >= all) throw new Error(`The filter left ${String(left)} of ${String(all)} nodes`);
      return `${String(left)} of ${String(all)} nodes`;
    });
    await steps.run('the list view', async () => {
      if (!(await clickButton(running.panel, 'List'))) throw new Error('No List button');
      await sleep(700);
      const applications = await running.panel.run<string>('document.body.innerText');
      if (!applications.includes('Applications (3)')) throw new Error('The list is not shown');
      await clickButton(running.panel, 'Graph');
      return undefined;
    });
    await steps.run('the panel asks for nothing outside the editor', () => {
      const { requests } = running.notes;
      if (requests.length > 0) return Promise.reject(new Error(requests.join(', ').slice(0, 300)));
      return Promise.resolve(undefined);
    });
  } finally {
    if (!(await running.close())) {
      steps.list.push({ name: 'the editor closes by itself', ok: false, detail: 'it was killed' });
    }
  }
}

/** Opens the panel on `workspace`, scans, and waits for the panel to say `expected`. */
async function panelSays(
  options: LaunchOptions,
  theme: string,
  workspace: string,
  expected: string,
): Promise<{ said: string; nodes: number }> {
  await forgetSession(options.profile ?? '');
  const editor = await launch(theme, workspace, options);
  try {
    await scan(editor);
    await until(
      editor.panel,
      `document.body.innerText.includes(${JSON.stringify(expected)})`,
      `the panel to say "${expected}"`,
      60,
    );
    await sleep(800);
    return {
      said: await editor.panel.run<string>('document.body.innerText'),
      nodes: await count(editor, '.react-flow__node'),
    };
  } finally {
    await editor.close();
  }
}

/** In restricted mode there is no command to run, and the editor's own page says why. */
async function restricted(options: LaunchOptions, theme: string): Promise<string> {
  // A profile that has never opened the folder, so that the editor has no trust decision for it.
  const opened = await launchWorkbench(theme, SAMPLE, {
    ...options,
    profile: path.join(options.profile ?? '', 'restricted'),
    settings: {
      ...QUIET,
      'security.workspace.trust.enabled': true,
      'security.workspace.trust.startupPrompt': 'never',
      'security.workspace.trust.banner': 'never',
    },
  });
  try {
    const { workbench } = opened;
    const read = (): Promise<string> => workbench.run<string>('document.body.innerText');
    await opened.key('F1', 112);
    await sleep(1200);
    await workbench.send('Input.insertText', { text: 'OutboundLens' });
    await sleep(1500);
    const palette = await workbench.run<string>(
      "document.querySelector('.quick-input-widget')?.innerText ?? ''",
    );
    await opened.key('Escape', 27);
    if (/OutboundLens: (Open|Scan Workspace)/.test(palette))
      throw new Error('The commands are offered in restricted mode');
    // Ctrl+Shift+X opens the Extensions view.
    await opened.key('KeyX', 88, 2 | 8);
    await sleep(2500);
    await workbench.send('Input.insertText', { text: '@installed outboundlens' });
    await sleep(3000);
    await click(workbench, '.extensions-viewlet .monaco-list-row');
    for (let attempt = 0; attempt < 60; attempt += 1) {
      if (/disabled in Restricted Mode|workspace is not trusted/i.test(await read()))
        return 'no command; the extension page says it is disabled in Restricted Mode';
      await sleep(500);
    }
    throw new Error('The editor does not say that the extension is disabled in Restricted Mode');
  } finally {
    await opened.close();
  }
}

export async function runChecks(context: CheckContext): Promise<Step[]> {
  const { root, editor, folders, options } = context;
  const { theme } = options;
  const launchOptions: LaunchOptions = {
    editor: editor.exe,
    profile: root,
    installed: true,
    extensions: folders.extensions,
    quit: true,
    settings: QUIET,
    extraArgs: EDITOR_ARGS,
    env: homeEnvironment(path.join(root, 'home')),
  };
  const steps = new Steps();
  const before = snapshot(SAMPLE);

  const installed = await steps.run('install into an empty profile', async () => {
    await context.install();
    const folder = readdirSync(folders.extensions).find((name) =>
      name.startsWith('huzaifa-dev.outboundlens-'),
    );
    if (folder === undefined) throw new Error('The extension folder is not there');
    return folder;
  });
  if (!installed) return steps.list;
  const network = watchNetwork(root);
  await corePath(steps, launchOptions, theme, network.sawAnalyzer);
  await steps.run('no connection leaves the machine', network.stop);

  const again = new Steps('after installing again: ');
  const reinstalled = await again.run('install over the first install', async () => {
    await context.install();
    return undefined;
  });
  if (reinstalled) await corePath(again, launchOptions, theme);
  steps.list.push(...again.list);

  const empty = path.join(root, 'no-dotnet-files');
  await mkdir(empty, { recursive: true });
  await writeFile(path.join(empty, 'notes.txt'), 'Nothing here for OutboundLens.\n');
  const workspace = path.join(root, 'two-folders.code-workspace');
  await writeFile(workspace, JSON.stringify({ folders: [{ path: SAMPLE }, { path: empty }] }));

  await steps.run('a missing runtime is explained', async () => {
    const missing = path.join(root, 'no-such-folder', 'dotnet');
    const { said, nodes } = await panelSays(
      { ...launchOptions, settings: { ...QUIET, 'outboundLens.dotnetPath': missing } },
      theme,
      SAMPLE,
      'runtime was found',
    );
    const absent = RUNTIME_WORDS.filter((word) => !said.includes(word));
    if (absent.length > 0) throw new Error(`The message does not say ${absent.join(', ')}`);
    if (nodes > 0) throw new Error('A graph was drawn');
    return 'names the runtime, the setting and the requirements; no graph';
  });
  await steps.run('a folder with no .NET files', async () => {
    await panelSays(launchOptions, theme, empty, 'does not look like a supported repository');
    return 'says it is not a supported repository';
  });
  await steps.run('a workspace with two folders', async () => {
    const { nodes } = await panelSays(launchOptions, theme, workspace, 'Scan complete');
    if (nodes === 0) throw new Error('No graph was drawn');
    return `${String(nodes)} nodes drawn`;
  });
  await steps.run('restricted mode', () => restricted(launchOptions, theme));
  // The last scan is of the fixture with the planted secret, with the most detailed log there is.
  await steps.run('the diagnostic output holds no secret', async () => {
    await panelSays(
      { ...launchOptions, extraArgs: [...EDITOR_ARGS, '--log=huzaifa-dev.outboundlens:trace'] },
      theme,
      HOSTILE,
      'Scan complete',
    );
    const logs = searchLogs(path.join(root, 'data', 'logs'));
    for (const event of ['extension.activated', 'analyzer.scan'])
      if (!logs.text.includes(event)) throw new Error(`The logs do not hold ${event}`);
    if (logs.found.length > 0) throw new Error(`The secret is in ${logs.found.join(', ')}`);
    return `${String(logs.files)} log files read, after a scan of the planted secret`;
  });

  await steps.run('uninstall', async () => {
    await context.uninstall();
    if (context.installed().includes('outboundlens.'))
      throw new Error('The extension is still listed');
    return undefined;
  });
  await steps.run('nothing is left running', async () => {
    await sleep(3000);
    const left = leftoverProcesses(listProcesses(), root, process.pid);
    if (left.length > 0)
      throw new Error(left.map((p) => `${String(p.pid)} ${p.command.slice(0, 120)}`).join('; '));
    return undefined;
  });
  await steps.run('no file in the sample changed', () => {
    const changed = existsSync(SAMPLE) ? changedFiles(before, snapshot(SAMPLE)) : ['(gone)'];
    if (changed.length > 0) return Promise.reject(new Error(changed.join(', ')));
    return Promise.resolve(`${String(before.size)} files`);
  });
  return steps.list;
}
