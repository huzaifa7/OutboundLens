/**
 * The screen-reader script of Feature 9 (`evidence/screen-reader-script.md`), walked in a real VS Code
 * by reading what a screen reader reads: the name, role and state the browser computes for the
 * focused element (its accessibility tree, the source NVDA and the other readers use in VS Code),
 * and the text each live region receives, with the time it arrived.
 *
 * This is NOT a screen-reader pass. Nothing is spoken; it cannot say whether a reader would announce
 * a region that changes for a moment, or how it phrases a name. It shows what the panel gives a reader
 * to work with, for each of the 20 steps, so a person's pass can be short and aimed.
 *
 *   node scripts/a11y-pass.ts
 *
 * Run by hand; it needs a display. It prints one block per step and exits 1 if a step shows a gap.
 */
import { cp, mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { clickButton, launch, until, type Editor, type Session } from './editor-pass.ts';

const ROOT = path.resolve(import.meta.dirname, '..');

interface Said {
  t: number;
  where: string;
  text: string;
  /** The region was added to the page with its text, which readers usually do not announce. */
  inserted: boolean;
}

interface Heard {
  role: string;
  name: string;
  state: string;
}

/** What the browser computes for the focused element. */
async function focused(panel: Session): Promise<Heard | undefined> {
  const objectId = await panel
    .object(
      '(document.activeElement && document.activeElement !== document.body) ? document.activeElement : null',
    )
    .catch(() => undefined);
  if (objectId === undefined) return undefined;
  const { node } = (await panel.send('DOM.describeNode', { objectId })) as {
    node: { backendNodeId: number };
  };
  const { nodes } = (await panel.send('Accessibility.getPartialAXTree', {
    backendNodeId: node.backendNodeId,
    fetchRelatives: false,
  })) as {
    nodes: {
      role?: { value: string };
      name?: { value: string };
      description?: { value: string };
      properties?: { name: string; value: { value: unknown } }[];
    }[];
  };
  const first = nodes[0];
  if (!first) return undefined;
  const wanted = ['pressed', 'checked', 'expanded', 'selected', 'disabled', 'level'];
  const state = (first.properties ?? [])
    .filter((p) => wanted.includes(p.name))
    .map((p) => `${p.name}=${String(p.value.value)}`)
    .join(' ');
  const hint = first.description?.value ? ` [hint: ${first.description.value}]` : '';
  return {
    role: first.role?.value ?? '?',
    name: first.name?.value ?? '',
    state: state + hint,
  };
}

const KEYS: Record<string, [string, number, string?]> = {
  Tab: ['Tab', 9],
  Enter: ['Enter', 13, '\r'],
  Space: [' ', 32, ' '],
  Escape: ['Escape', 27],
  ArrowRight: ['ArrowRight', 39],
  ArrowDown: ['ArrowDown', 40],
};

async function press(panel: Session, name: keyof typeof KEYS): Promise<void> {
  const [key, code, text] = KEYS[name] as [string, number, string?];
  await panel.send('Input.dispatchKeyEvent', {
    type: text === undefined ? 'rawKeyDown' : 'keyDown',
    key,
    code: name === 'Space' ? 'Space' : key,
    windowsVirtualKeyCode: code,
    ...(text === undefined ? {} : { text }),
  });
  await panel.send('Input.dispatchKeyEvent', {
    type: 'keyUp',
    key,
    code: name === 'Space' ? 'Space' : key,
    windowsVirtualKeyCode: code,
  });
  await sleep(150);
}

/** From the title, so that the keys go to the panel and the first Tab reaches the first control. */
const fromTitle = (panel: Session): Promise<boolean> =>
  panel.run<boolean>(`(() => {
    document.activeElement?.blur();
    const h = document.querySelector('h1');
    if (!h) return false;
    h.tabIndex = -1; h.focus(); h.removeAttribute('tabindex');
    return true;
  })()`);

/** Starts a log of every text a live region receives. */
const WATCH = `(() => {
  window.__said = [];
  const live = '[aria-live]:not([aria-live="off"]),[role="status"],[role="alert"]';
  new MutationObserver((records) => {
    const seen = new Set();
    for (const m of records) {
      const target = m.target.nodeType === 3 ? m.target.parentElement : m.target;
      let region = target && target.closest ? target.closest(live) : null;
      let inserted = false;
      if (!region) {
        for (const added of m.addedNodes) {
          if (added.nodeType !== 1) continue;
          const inner = added.matches(live) ? added : added.querySelector(live);
          if (inner) { region = inner; inserted = true; }
        }
      } else if ([...m.addedNodes].some((n) => n === region)) inserted = true;
      if (!region || seen.has(region)) continue;
      seen.add(region);
      window.__said.push({ t: performance.now(), inserted,
        where: region.getAttribute('data-testid') || region.className || region.tagName,
        text: region.textContent.trim().slice(0, 200) });
    }
  }).observe(document.body, { subtree: true, childList: true, characterData: true });
  return true;
})()`;

const said = async (panel: Session): Promise<Said[]> => {
  const all = await panel.run<Said[]>('window.__said.splice(0)');
  return all;
};

interface Row {
  step: number;
  did: string;
  heard: string[];
  verdict: 'ok' | 'gap' | 'check';
  note: string;
}
const rows: Row[] = [];
const record = (row: Row): void => {
  rows.push(row);
  const mark = row.verdict === 'ok' ? 'OK   ' : row.verdict === 'gap' ? 'GAP  ' : 'CHECK';
  console.log(`\n[${mark}] step ${String(row.step)}: ${row.did}`);
  for (const line of row.heard) console.log(`        ${line}`);
  if (row.note) console.log(`        -> ${row.note}`);
};

const show = (h: Heard | undefined): string =>
  h === undefined
    ? '(focus is not on the panel)'
    : `${h.role} "${h.name}"${h.state ? ` ${h.state}` : ''}`;
const lines = (list: Said[]): string[] =>
  list.map(
    (s) =>
      `live ${s.inserted ? '[ADDED WITH TEXT] ' : ''}${s.where.split(' ')[0] ?? ''}: "${s.text}"`,
  );

async function tabTo(
  panel: Session,
  match: (h: Heard) => boolean,
  limit = 60,
): Promise<Heard | undefined> {
  for (let i = 0; i < limit; i += 1) {
    await press(panel, 'Tab');
    const h = await focused(panel);
    if (h && match(h)) return h;
    if (!h) return undefined;
  }
  return undefined;
}

/** From a node of the graph, the arrow keys to the nearest dependency (applications are on the left). */
async function toDependency(panel: Session): Promise<Heard | undefined> {
  let at = await focused(panel);
  for (let i = 0; i < 8 && at && !/, dependency,/.test(at.name); i += 1) {
    await press(panel, i < 4 ? 'ArrowRight' : 'ArrowDown');
    at = await focused(panel);
  }
  return at;
}

async function prepare(editor: Editor): Promise<Session> {
  const { panel } = editor;
  await until(panel, "document.querySelector('button') !== null", 'the panel to appear', 60);
  await panel.run(WATCH);
  await fromTitle(panel);
  return panel;
}

/** A copy of two small fixtures, so that changing a file leaves the repository alone. */
async function copyFixtures(): Promise<string> {
  const root = await mkdtemp(path.join(tmpdir(), 'outboundlens-a11y-'));
  for (const name of ['basic-webapi', 'worker-with-tests']) {
    await cp(path.join(ROOT, 'tests', 'fixtures', name), path.join(root, name), {
      recursive: true,
      filter: (source) => !/[\\/](bin|obj)([\\/]|$)/.test(source),
    });
  }
  return root;
}

async function smallWorkspaceSteps(): Promise<string> {
  const workspace = await copyFixtures();
  const editor = await launch('Default Dark Modern', workspace);
  try {
    const panel = await prepare(editor);

    // 1
    const heading = await panel.run<string>(
      "[...document.querySelectorAll('h1,h2,h3')].map((h) => h.tagName + ' ' + h.textContent.trim()).join(' | ')",
    );
    await press(panel, 'Tab');
    const first = await focused(panel);
    record({
      step: 1,
      did: 'Tab to the first control',
      heard: [show(first), `headings: ${heading}`],
      verdict:
        first && /^button/.test(first.role) && first.name && /H1/.test(heading) ? 'ok' : 'gap',
      note: '',
    });

    // 2
    await said(panel);
    await press(panel, 'Enter');
    await sleep(2500);
    const afterCheck = await focused(panel);
    const check = await said(panel);
    record({
      step: 2,
      did: 'Enter on "Check analyzer"',
      heard: [`focus stays on: ${show(afterCheck)}`, ...lines(check)],
      verdict:
        check.length > 0 && afterCheck?.name === first?.name && check.every((c) => !c.inserted)
          ? 'ok'
          : 'gap',
      note: check.length === 0 ? 'no live region said anything' : '',
    });

    // 3
    await said(panel);
    const scan = await tabTo(panel, (h) => /Scan workspace/.test(h.name));
    await press(panel, 'Enter');
    await until(
      panel,
      "document.body.innerText.includes('Scan complete')",
      'the scan to finish',
      120,
    );
    await sleep(500);
    const scanSaid = await said(panel);
    record({
      step: 3,
      did: 'Tab to "Scan workspace", Enter',
      heard: [show(scan), ...lines(scanSaid)],
      verdict:
        scanSaid.some((s) => /Scanning/.test(s.text)) &&
        scanSaid.some((s) => /Scan complete/.test(s.text))
          ? 'ok'
          : 'gap',
      note: '',
    });

    // 5 and 6
    await fromTitle(panel);
    const views: string[] = [];
    for (const name of ['Graph', 'List']) {
      const h = await tabTo(panel, (x) => x.name === name);
      views.push(show(h));
    }
    record({
      step: 5,
      did: 'Tab to the Graph and List buttons',
      heard: views,
      verdict: views.every((v) => /pressed=/.test(v)) ? 'ok' : 'gap',
      note: 'the current view is carried by "pressed"',
    });
    await said(panel);
    await press(panel, 'Enter');
    await sleep(600);
    const listText = await panel.run<string>('document.body.innerText.slice(0, 400)');
    const stale = /Drawing the graph|react-flow/i.test(listText);
    await fromTitle(panel);
    await tabTo(panel, (x) => x.name === 'Graph');
    await press(panel, 'Enter');
    await sleep(800);
    const viewSaid = await said(panel);
    record({
      step: 6,
      did: 'List, then Graph',
      heard: [
        `focus after pressing List stays on the button: ${show(await focused(panel))}`,
        ...lines(viewSaid),
      ],
      verdict: stale ? 'gap' : 'check',
      note:
        viewSaid.length === 0
          ? 'the view change itself is silent; only the pressed state tells a reader which view is current'
          : '',
    });

    // 7
    await fromTitle(panel);
    const search = await tabTo(panel, (h) => /Search/i.test(h.name));
    await said(panel);
    await panel.send('Input.insertText', { text: 'Redis' });
    await sleep(1200);
    const typed = await said(panel);
    record({
      step: 7,
      did: 'Tab to the search field, type "Redis"',
      heard: [show(search), ...lines(typed)],
      verdict: typed.some((t) => /Showing \d+ of/.test(t.text)) ? 'ok' : 'check',
      note:
        typed.length === 0
          ? 'no count announced (the fixtures may hold no match, check the text)'
          : '',
    });

    // 8
    await panel.run("document.querySelector('.filter-search').value = ''; true");
    await panel.send('Input.insertText', { text: '' });
    await clickButton(panel, 'Reset search and filters');
    await fromTitle(panel);
    const box = await tabTo(panel, (h) => h.role === 'checkbox');
    await said(panel);
    await press(panel, 'Space');
    await sleep(900);
    const boxSaid = await said(panel);
    record({
      step: 8,
      did: 'Tab to a filter checkbox, Space',
      heard: [show(box), `now: ${show(await focused(panel))}`, ...lines(boxSaid)],
      verdict:
        box && /checked=/.test(box.state) && boxSaid.some((s) => /Showing/.test(s.text))
          ? 'ok'
          : 'gap',
      note: '',
    });
    await clickButton(panel, 'Reset search and filters');

    // 9
    const zoom: string[] = [];
    await fromTitle(panel);
    for (const label of ['Zoom in', 'Zoom out', 'Fit to view']) {
      const h = await tabTo(panel, (x) => x.name === label);
      zoom.push(show(h));
    }
    await press(panel, 'Tab');
    const past = await focused(panel);
    record({
      step: 9,
      did: 'Tab to Zoom in, Zoom out, Fit to view and on',
      heard: [...zoom, `next stop: ${show(past)}`],
      verdict: zoom.every(
        (z) => !/""/.test(z) && !/undefined/.test(z) && z !== '(focus is not on the panel)',
      )
        ? 'ok'
        : 'gap',
      note: '',
    });

    // 10, 11, 12
    await fromTitle(panel);
    // The graph is one tab stop; the arrow keys move between nodes, applications on the left.
    const entry = await tabTo(
      panel,
      (h) => /, (application|dependency),/.test(h.name) && h.role === 'button',
      80,
    );
    const node = await toDependency(panel);
    await press(panel, 'ArrowDown');
    const next = await focused(panel);
    record({
      step: 10,
      did: 'Tab into the graph, arrow to another node',
      heard: [
        `Tab reaches: ${show(entry)}`,
        `arrows reach: ${show(node)}`,
        `after ArrowDown: ${show(next)}`,
      ],
      verdict:
        node &&
        /, dependency,/.test(node.name) &&
        /used by|uses|unattributed|shared/.test(node.name)
          ? 'ok'
          : 'gap',
      note: 'the name carries kind, category, status and connections',
    });
    await said(panel);
    await press(panel, 'Enter');
    await sleep(900);
    const opened = await said(panel);
    const heading2 = await panel.run<string>(
      "(document.querySelector('.graph-inspector h2, .graph-inspector h3, .graph-inspector [role=heading]')?.textContent ?? '').trim()",
    );
    record({
      step: 11,
      did: 'Enter on a node',
      heard: [`inspector heading: "${heading2}"`, ...lines(opened)],
      verdict: heading2 && opened.some((o) => /evidence/.test(o.text)) ? 'ok' : 'gap',
      note: '',
    });
    const items: string[] = [];
    let link: Heard | undefined;
    for (let i = 0; i < 12; i += 1) {
      await press(panel, 'Tab');
      const h = await focused(panel);
      if (!h) break;
      items.push(show(h));
      if (h.role === 'button' && /\.\w+:\d+/.test(h.name)) {
        link = h;
        break;
      }
    }
    record({
      step: 12,
      did: 'Tab through the inspector',
      heard: items,
      verdict: link ? 'ok' : 'gap',
      note: link ? '' : 'no evidence link reached',
    });

    // 13
    await press(panel, 'Enter');
    await sleep(2500);
    const title = await editor.workbench.run<string>(
      "[...document.querySelectorAll('.tab.active')].map((t) => t.getAttribute('aria-label') ?? t.textContent.trim()).join(' | ')",
    );
    record({
      step: 13,
      did: 'Enter on the evidence link',
      heard: [show(link), `the editor's active tabs: ${title}`],
      verdict: link?.name && /appsettings|\.cs|\.json|\.csproj/i.test(title) ? 'ok' : 'check',
      note: '',
    });

    // 14
    await fromTitle(panel);
    await tabTo(
      panel,
      (h) => /, (application|dependency),/.test(h.name) && h.role === 'button',
      80,
    );
    const reopen = await toDependency(panel);
    await press(panel, 'Enter');
    await sleep(700);
    for (let i = 0; i < 4; i += 1) await press(panel, 'Tab');
    await press(panel, 'Escape');
    await sleep(500);
    const back = await focused(panel);
    const open = await panel.run<boolean>("document.querySelector('.graph-inspector') !== null");
    record({
      step: 14,
      did: 'Escape in the inspector',
      heard: [
        show(reopen),
        `after Escape the inspector is ${open ? 'STILL OPEN' : 'closed'}; focus: ${show(back)}`,
      ],
      verdict: !open && back ? 'ok' : 'gap',
      note: '',
    });

    // 15
    await fromTitle(panel);
    const legend = await tabTo(panel, (h) => /legend/i.test(h.name));
    const attribution = await tabTo(panel, (h) => /attribution/i.test(h.name), 80);
    const legendText = await panel.run<string>(
      "document.querySelector('.graph-legend, .legend')?.innerText?.slice(0, 120) ?? ''",
    );
    record({
      step: 15,
      did: 'Find the legend control and the attribution link',
      heard: [
        show(legend),
        show(attribution),
        `legend text: "${legendText.replace(/\n/g, ' / ')}"`,
      ],
      verdict: legend && attribution?.name ? 'ok' : 'gap',
      note: '',
    });

    // 20: change a settings file in the workspace, after the scan.
    await said(panel);
    await writeFile(
      path.join(workspace, 'basic-webapi', 'appsettings.json'),
      JSON.stringify({ Changed: { Url: 'https://changed.invalid/' } }),
    );
    await sleep(500);
    await until(
      panel,
      "document.body.innerText.includes('may be out of date')",
      'the out-of-date notice',
      30,
    ).catch(() => undefined);
    const stale2 = await said(panel);
    record({
      step: 20,
      did: 'Change and save a settings file after a scan',
      heard: lines(stale2),
      verdict:
        stale2.some((s) => /out of date/.test(s.text)) && stale2.every((s) => !s.inserted)
          ? 'ok'
          : 'gap',
      note: stale2.some((s) => s.inserted)
        ? 'the notice is added to the page with its text; many readers skip a region that appears already full'
        : '',
    });
  } finally {
    await editor.close();
  }
  return workspace;
}

async function otherSteps(): Promise<void> {
  // 4 and 19: the large workspace, cancelling and the busy line.
  const large = await mkdtemp(path.join(tmpdir(), 'outboundlens-a11y-large-'));
  for (let project = 0; project < 50; project += 1) {
    const folder = path.join(large, `Service${String(project)}`);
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
    await writeFile(path.join(folder, 'appsettings.json'), JSON.stringify({ Services: services }));
  }
  let editor = await launch('Default Dark Modern', large);
  try {
    const panel = await prepare(editor);
    // 4
    await clickButton(panel, 'Scan workspace');
    await sleep(100);
    await said(panel);
    const cancel = await tabTo(panel, (h) => h.name === 'Cancel', 15);
    await press(panel, 'Space');
    await sleep(1500);
    const cancelled = await said(panel);
    const afterCancel = await focused(panel);
    record({
      step: 4,
      did: 'While scanning the large workspace, Tab to Cancel, Space',
      heard: [show(cancel), `focus after: ${show(afterCancel)}`, ...lines(cancelled)],
      verdict:
        cancel && afterCancel && cancelled.some((c) => /cancel/i.test(c.text))
          ? 'ok'
          : cancel
            ? 'gap'
            : 'check',
      note: cancel ? '' : 'the scan ended before Cancel could be reached on this machine',
    });
    // 19
    await clickButton(panel, 'Scan workspace');
    await until(panel, "document.body.innerText.includes('Scan complete')", 'the scan', 300);
    await until(
      panel,
      "document.querySelectorAll('.react-flow__node').length > 100 && (() => { const l = document.querySelector('.graph-busy'); return !l || !l.textContent; })()",
      'the drawing to finish',
      300,
    );
    const drawing = await said(panel);
    const said19 = drawing.filter((d) => /drawing-announcement/.test(d.where));
    const start = said19.find((b) => /Drawing the graph/.test(b.text));
    const end = said19.find((b) => /Graph drawn/.test(b.text));
    const inOrder = Boolean(start && end && start.t <= end.t);
    const lateFor = start && end ? Math.round(end.t - start.t) : 0;
    record({
      step: 19,
      did: 'Scan the large workspace (5,000 dependencies)',
      heard: lines(drawing),
      verdict: inOrder && said19.every((b) => !b.inserted) ? 'ok' : 'gap',
      note: `the always-present status region said "Drawing the graph" and then "Graph drawn." ${String(lateFor)} ms later; a person should still listen for both`,
    });
  } finally {
    await editor.close();
    await rm(large, { recursive: true, force: true, maxRetries: 8 }).catch(() => undefined);
  }

  // 16: a folder with no .NET files.
  const plain = await mkdtemp(path.join(tmpdir(), 'outboundlens-a11y-plain-'));
  await writeFile(path.join(plain, 'notes.txt'), 'nothing here');
  editor = await launch('Default Dark Modern', plain);
  try {
    const panel = await prepare(editor);
    await clickButton(panel, 'Scan workspace');
    await until(
      panel,
      "document.body.innerText.includes('supported repository') || document.body.innerText.includes('No applications')",
      'the empty result',
      60,
    );
    await sleep(600);
    const empty = await said(panel);
    const message = await panel.run<string>(
      "(document.querySelector('.graph-state, [role=status]:not(.status)')?.textContent ?? '').trim().slice(0, 160)",
    );
    record({
      step: 16,
      did: 'Scan a folder with no .NET files',
      heard: [`message: "${message}"`, ...lines(empty)],
      verdict:
        message && empty.some((e) => /supported|found/.test(e.text) && !e.inserted) ? 'ok' : 'gap',
      note: empty.some((e) => e.inserted)
        ? 'the message is added to the page already holding its text'
        : '',
    });
  } finally {
    await editor.close();
    await rm(plain, { recursive: true, force: true, maxRetries: 8 }).catch(() => undefined);
  }

  // 17: no folder open.
  editor = await launch('Default Dark Modern', undefined);
  try {
    const panel = await prepare(editor);
    await said(panel);
    await clickButton(panel, 'Scan workspace');
    await sleep(1500);
    const heard = await said(panel);
    const text = await panel.run<string>(
      "document.body.innerText.slice(0, 400).replace(/\\n/g, ' / ')",
    );
    const first = await (async () => {
      await fromTitle(panel);
      await press(panel, 'Tab');
      return focused(panel);
    })();
    record({
      step: 17,
      did: 'No folder open: press Scan workspace',
      heard: [`page: ${text}`, ...lines(heard), `first control: ${show(first)}`],
      verdict: /Open a folder/.test(text)
        ? heard.some((h) => /Open a folder/.test(h.text) && !h.inserted)
          ? 'ok'
          : 'check'
        : 'gap',
      note: heard.some((h) => h.inserted)
        ? 'the message is added to the page already holding its text'
        : '',
    });
  } finally {
    await editor.close();
  }

  // 18: the hostile fixture.
  editor = await launch('Default Dark Modern', path.join(ROOT, 'tests', 'fixtures', 'hostile'));
  try {
    const panel = await prepare(editor);
    await clickButton(panel, 'Scan workspace');
    await until(panel, "document.querySelector('.react-flow__node') !== null", 'the graph', 120);
    await sleep(800);
    await fromTitle(panel);
    const names: string[] = [];
    const first = await tabTo(panel, (h) => h.role === 'button' && /invalid/.test(h.name), 80);
    if (first) names.push(show(first));
    for (let i = 0; i < 4; i += 1) {
      await press(panel, 'ArrowDown');
      const h = await focused(panel);
      if (h) names.push(show(h));
    }
    const ran = await panel.run<boolean>('window.__outboundlensCorpusRan === true');
    const scriptNames = names.filter((n) => /<|javascript:|onerror|__proto__/.test(n));
    record({
      step: 18,
      did: 'Scan the hostile fixture and move through the nodes',
      heard: [
        ...names,
        `script ran: ${ran ? 'YES' : 'no'}; names that carry markup, read as text: ${String(scriptNames.length)}`,
      ],
      verdict: !ran ? 'ok' : 'gap',
      note: '',
    });
  } finally {
    await editor.close();
  }
}

async function main(): Promise<void> {
  const keep = await smallWorkspaceSteps();
  await rm(keep, { recursive: true, force: true, maxRetries: 8 }).catch(() => undefined);
  await otherSteps();
  rows.sort((a, b) => a.step - b.step);
  console.log('\n== summary ==');
  for (const row of rows) console.log(`step ${String(row.step).padStart(2)}  ${row.verdict}`);
  if (rows.some((r) => r.verdict === 'gap')) process.exitCode = 1;
}

await main();
