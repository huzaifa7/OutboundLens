import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import type {
  ConfigurationFinding,
  Diagnostic,
  ScanProgress,
  ScanSummary,
  ScanStatusPayload,
  ScanResultsPayload,
  SourceFinding,
} from '@outboundlens/contracts';
import type {
  ScanHandlers,
  ScanOutcome,
} from '../../src/extension/src/analyzer/analyzer-client.ts';
import { ScanController, type ScanFolder } from '../../src/extension/src/scan/scan-controller.ts';
import { Logger } from '../../src/extension/src/logging/logger.ts';
import { createRedactor } from '../../src/extension/src/logging/redactor.ts';
import { attributionRecords } from './fakes/attribution-records.ts';

const finding = (line: number): ConfigurationFinding => ({
  id: '0123456789abcdef0123456789abcdef',
  status: 'confirmed',
  kind: 'web_address',
  label: 'orders.invalid',
  maskedValue: 'https://orders.invalid',
  location: { filePath: 'appsettings.json', line },
  workspaceFolder: 0,
  configKeyPath: 'OrdersApi:BaseUrl',
  isLocal: false,
  isGitIgnored: false,
});

const sourceFinding = (line: number): SourceFinding => ({
  id: '1123456789abcdef0123456789abcdef',
  status: 'confirmed',
  category: 'database',
  literalType: 'connection_string',
  label: 'db.invalid/Orders',
  maskedValue: 'Server=db.invalid;Database=Orders',
  patternId: 'db.sqlServer',
  api: 'new SqlConnection',
  location: { filePath: 'Orders.cs', line, column: 1 },
  workspaceFolder: 0,
  isLocal: false,
  isGitIgnored: false,
});

const problem: Diagnostic = {
  code: 'scan.file_malformed',
  severity: 'warning',
  message: 'The file could not be parsed.',
  source: 'analyzer',
  workspaceFolder: 0,
};

const nothingAttributed = {
  applications: [],
  reviewProjects: [],
  dependencies: [],
  attributions: [],
  unassigned: [],
};

const summary: ScanSummary = {
  state: 'complete',
  configFilesFound: 1,
  filesAnalysed: 1,
  filesSkipped: 0,
  filesFailed: 0,
  findingCount: 2,
  diagnosticCount: 1,
  durationMs: 12,
};

interface Run {
  paths: readonly string[];
  handlers: ScanHandlers;
  signal: AbortSignal;
  finish(outcome: ScanOutcome): void;
}

interface Notification {
  cancel: () => void;
  reports: ScanProgress[];
  closed: boolean;
}

function setup(folders: ScanFolder[] = [{ name: 'shop', path: '/work/shop' }]) {
  const runs: Run[] = [];
  const statuses: ScanStatusPayload[] = [];
  const results: ScanResultsPayload[] = [];
  const onDiagnostic = vi.fn();
  const notifications: Notification[] = [];
  /** For each scan's results, the files it was asked to fingerprint. */
  const fingerprinted: string[][] = [];
  /** The time the controller sees; tests move it. */
  const clock = { at: '2026-12-12T14:30:00Z' };
  const controller = new ScanController({
    now: () => new Date(clock.at),
    fingerprints: () => {
      const files: string[] = [];
      const set = fingerprinted.push(files);
      return {
        add: (folderPath, workspaceFolder, filePath) => {
          files.push(`${folderPath}|${String(workspaceFolder)}|${filePath}`);
        },
        of: (_, filePath) =>
          Promise.resolve({ hash: `${String(set)}:${filePath}`, modifiedDuringScan: false }),
      };
    },
    analyzer: {
      scan: (paths, handlers, signal) =>
        new Promise<ScanOutcome>((finish) => {
          runs.push({ paths, handlers, signal, finish });
        }),
    },
    workspaceFolders: () => folders,
    logger: new Logger(
      {
        trace: () => undefined,
        debug: () => undefined,
        info: () => undefined,
        warn: () => undefined,
        error: () => undefined,
      },
      createRedactor(),
    ),
    onDiagnostic,
    showProgress: (cancel) => {
      const notification: Notification = { cancel, reports: [], closed: false };
      notifications.push(notification);
      return {
        report: (progress) => notification.reports.push(progress),
        close: () => {
          notification.closed = true;
        },
      };
    },
  });
  controller.subscribe({
    status: (payload) => statuses.push(payload),
    results: (payload) => results.push(payload),
  });
  const run = (index = 0): Run => {
    const found = runs[index];
    if (!found) throw new Error('no scan was started');
    return found;
  };
  return {
    controller,
    runs,
    run,
    statuses,
    results,
    onDiagnostic,
    folders,
    notifications,
    fingerprinted,
    clock,
  };
}

describe('ScanController', () => {
  it('starts idle with nothing to show', () => {
    const { controller } = setup();

    expect(controller.status()).toEqual({ state: 'idle' });
    expect(controller.results()).toEqual({
      reset: true,
      findings: [],
      sourceFindings: [],
      ...nothingAttributed,
      diagnostics: [],
      folderNames: [],
    });
  });

  it('scans every workspace folder and clears the view first', () => {
    const { controller, run, statuses, results } = setup([
      { name: 'shop', path: '/work/shop' },
      { name: 'billing', path: '/work/billing' },
    ]);

    void controller.start();

    expect(run().paths).toEqual(['/work/shop', '/work/billing']);
    expect(statuses).toEqual([{ state: 'running' }]);
    expect(results).toEqual([
      {
        reset: true,
        findings: [],
        sourceFindings: [],
        ...nothingAttributed,
        diagnostics: [],
        folderNames: ['shop', 'billing'],
      },
    ]);
  });

  it('holds and publishes source findings, and clears them for a new scan', async () => {
    const { controller, run, results } = setup();
    const done = controller.start();

    run().handlers.batch({ findings: [], sourceFindings: [sourceFinding(1)], diagnostics: [] });
    run().handlers.batch({ findings: [], sourceFindings: [sourceFinding(2)], diagnostics: [] });
    run().finish({ kind: 'completed', summary });
    await done;

    expect(results.slice(1).map((r) => r.sourceFindings)).toEqual([
      [sourceFinding(1)],
      [sourceFinding(2)],
    ]);
    expect(controller.results().sourceFindings).toEqual([sourceFinding(1), sourceFinding(2)]);

    void controller.start();

    expect(controller.results().sourceFindings).toEqual([]);
  });

  it('holds, publishes and appends attribution records', async () => {
    const { controller, run, results } = setup();
    const done = controller.start();
    const { application, reviewProject, dependency, attribution, unassigned } = attributionRecords(
      finding(1).id,
    );

    run().handlers.batch({ findings: [finding(1)], diagnostics: [] });
    run().handlers.batch({
      findings: [],
      diagnostics: [],
      applications: [application],
      reviewProjects: [reviewProject],
      dependencies: [dependency],
    });
    run().handlers.batch({
      findings: [],
      diagnostics: [],
      attributions: [attribution],
      unassigned: [unassigned],
    });
    run().finish({ kind: 'completed', summary });
    await done;

    expect(results.at(-1)).toMatchObject({
      reset: false,
      applications: [],
      attributions: [attribution],
      unassigned: [unassigned],
    });
    expect(controller.results()).toMatchObject({
      applications: [application],
      reviewProjects: [reviewProject],
      dependencies: [dependency],
      attributions: [attribution],
      unassigned: [unassigned],
    });
  });

  it.each([
    ['source reference', sourceFinding(1)],
    ['configuration entry', finding(1)],
  ])('finds a held %s together with the folder it was found in', (_, held) => {
    const { controller, run } = setup();
    void controller.start();
    run().handlers.batch({
      findings: 'configKeyPath' in held ? [held] : [],
      sourceFindings: 'patternId' in held ? [held] : [],
      diagnostics: [],
    });

    expect(controller.finding(0, held.id)).toMatchObject({
      finding: held,
      folderPath: '/work/shop',
    });
    expect(controller.finding(1, held.id)).toBeUndefined();
    expect(controller.finding(0, 'f'.repeat(32))).toBeUndefined();
  });

  it('fingerprints the files of evidence as each batch arrives', async () => {
    const { controller, run, fingerprinted } = setup();
    void controller.start();
    const declared = { filePath: 'Urls.cs', line: 3, column: 9 };

    run().handlers.batch({
      findings: [finding(1)],
      sourceFindings: [{ ...sourceFinding(1), declaredAt: declared }],
      diagnostics: [],
    });

    expect(fingerprinted.at(-1)).toEqual([
      '/work/shop|0|appsettings.json',
      '/work/shop|0|Orders.cs',
      '/work/shop|0|Urls.cs',
    ]);
    expect(await controller.finding(0, finding(1).id)?.fingerprint('appsettings.json')).toEqual(
      expect.objectContaining({ modifiedDuringScan: false }),
    );
  });

  it('never sends a fingerprint to the Webview', () => {
    const { controller, run, results } = setup();
    void controller.start();

    run().handlers.batch({ findings: [finding(1)], diagnostics: [] });

    expect(JSON.stringify([results, controller.results()])).not.toMatch(
      /hash|modifiedDuringScan|work\/shop/,
    );
  });

  it('publishes progress and each batch, then the final state', async () => {
    const { controller, run, statuses, results } = setup();
    const done = controller.start();
    const progress = { directoriesVisited: 1, filesAnalysed: 1, findingsSoFar: 1 };

    run().handlers.batch({ findings: [finding(1)], diagnostics: [] });
    run().handlers.progress(progress);
    run().handlers.batch({ findings: [finding(2)], diagnostics: [problem] });
    run().finish({ kind: 'completed', summary });
    await done;

    expect(statuses).toEqual([
      { state: 'running' },
      { state: 'running', progress },
      { state: 'complete', summary, resultsAt: '2026-12-12T14:30:00Z' },
    ]);
    expect(results.slice(1)).toEqual([
      {
        reset: false,
        findings: [finding(1)],
        sourceFindings: [],
        ...nothingAttributed,
        diagnostics: [],
        folderNames: ['shop'],
      },
      {
        reset: false,
        findings: [finding(2)],
        sourceFindings: [],
        ...nothingAttributed,
        diagnostics: [problem],
        folderNames: ['shop'],
      },
    ]);
    expect(controller.status()).toEqual({
      state: 'complete',
      summary,
      resultsAt: '2026-12-12T14:30:00Z',
    });
    expect(controller.results()).toEqual({
      reset: true,
      findings: [finding(1), finding(2)],
      sourceFindings: [],
      ...nothingAttributed,
      diagnostics: [problem],
      folderNames: ['shop'],
    });
  });

  it('takes the partial state from the summary', async () => {
    const { controller, run } = setup();
    const done = controller.start();

    run().finish({ kind: 'completed', summary: { ...summary, state: 'partial' } });
    await done;

    expect(controller.status().state).toBe('partial');
  });

  it('keeps what arrived when a scan fails, and shows why', async () => {
    const { controller, run, onDiagnostic } = setup();
    const diagnostic: Diagnostic = {
      code: 'analyzer.exit_nonzero',
      severity: 'error',
      message: 'Stopped.',
      source: 'extension',
    };
    const done = controller.start();

    run().handlers.batch({ findings: [finding(1)], diagnostics: [] });
    run().finish({ kind: 'failed', diagnostic });
    await done;

    expect(controller.status()).toEqual({
      state: 'failed',
      diagnostic,
      resultsAt: '2026-12-12T14:30:00Z',
    });
    expect(controller.results().findings).toHaveLength(1);
    expect(onDiagnostic).toHaveBeenCalledWith(diagnostic);
  });

  it('runs only one scan at a time', async () => {
    const { controller, runs, run } = setup();

    const first = controller.start();
    const second = controller.start();

    expect(runs).toHaveLength(1);
    run().finish({ kind: 'completed', summary });
    await Promise.all([first, second]);
  });

  it('clears the previous result when a new scan starts', async () => {
    const { controller, run } = setup();
    const first = controller.start();
    run().handlers.batch({ findings: [finding(1)], diagnostics: [problem] });
    run().finish({ kind: 'completed', summary });
    await first;

    void controller.start();

    expect(controller.status()).toEqual({ state: 'running' });
    expect(controller.results().findings).toEqual([]);
    expect(controller.results().diagnostics).toEqual([]);
  });

  it('reports that no folder is open, and scans once one is', () => {
    const { controller, runs, statuses, folders } = setup([]);

    void controller.start();

    expect(runs).toHaveLength(0);
    expect(statuses).toEqual([{ state: 'no_workspace' }]);

    folders.push({ name: 'shop', path: '/work/shop' });
    void controller.start();

    expect(runs).toHaveLength(1);
    expect(controller.status().state).toBe('running');
  });

  it('cancels the running scan, keeping what arrived and showing no error', async () => {
    const { controller, run, onDiagnostic } = setup();
    const done = controller.start();
    run().handlers.batch({ findings: [finding(1)], diagnostics: [] });

    controller.cancel();
    expect(run().signal.aborted).toBe(true);
    run().finish({ kind: 'cancelled' });
    await done;

    expect(controller.status()).toEqual({
      state: 'cancelled',
      resultsAt: '2026-12-12T14:30:00Z',
    });
    expect(controller.results().findings).toHaveLength(1);
    expect(onDiagnostic).not.toHaveBeenCalled();
  });

  it('ignores a cancel when nothing is running', () => {
    const { controller, statuses } = setup();

    controller.cancel();

    expect(statuses).toEqual([]);
  });

  it('shows a progress notification while running', () => {
    const { controller, run, notifications } = setup();
    void controller.start();
    void controller.start();
    const progress = { directoriesVisited: 1, filesAnalysed: 1, findingsSoFar: 1 };

    run().handlers.progress(progress);

    expect(notifications).toHaveLength(1);
    expect(notifications[0]?.reports).toEqual([progress]);
    expect(notifications[0]?.closed).toBe(false);
  });

  it('cancels from the notification', () => {
    const { controller, run, notifications } = setup();
    void controller.start();

    notifications[0]?.cancel();

    expect(run().signal.aborted).toBe(true);
  });

  it.each<ScanOutcome>([
    { kind: 'completed', summary },
    { kind: 'cancelled' },
    {
      kind: 'failed',
      diagnostic: { code: 'x', severity: 'error', message: 'No.', source: 'extension' },
    },
  ])('closes the notification when the scan ends: $kind', async (outcome) => {
    const { controller, run, notifications } = setup();
    const done = controller.start();

    run().finish(outcome);
    await done;

    expect(notifications[0]?.closed).toBe(true);
  });

  it('has no way to write to editor storage, and neither does the rest of the host (FR-016)', () => {
    const source = join(import.meta.dirname, '../../src/extension/src');
    const files = readdirSync(source, { recursive: true, encoding: 'utf8' }).filter((f) =>
      f.endsWith('.ts'),
    );

    expect(files.length).toBeGreaterThan(5);
    for (const file of files) {
      expect(readFileSync(join(source, file), 'utf8'), file).not.toMatch(
        /\b(globalState|workspaceState|storageUri|globalStorageUri|secrets\.store|writeFile)\b/,
      );
    }
  });

  it('stops publishing to a listener that unsubscribes', () => {
    const { controller, statuses } = setup();
    const extra: ScanStatusPayload[] = [];
    const unsubscribe = controller.subscribe({
      status: (payload) => extra.push(payload),
      results: () => undefined,
    });

    unsubscribe();
    void controller.start();

    expect(extra).toEqual([]);
    expect(statuses).toHaveLength(1);
  });
});

describe('ScanController while scanning again (Feature 5, FR-028)', () => {
  const records = attributionRecords(finding(1).id);
  /** What a scan that found an application and a dependency sends. */
  const grouped = (line: number) => ({
    findings: [finding(line)],
    sourceFindings: [sourceFinding(line)],
    diagnostics: [],
    applications: [records.application],
    dependencies: [records.dependency],
    attributions: [records.attribution],
  });
  const diagnostic: Diagnostic = {
    code: 'analyzer.exit_nonzero',
    severity: 'error',
    message: 'Stopped.',
    source: 'extension',
  };
  const lines = (payload: ScanResultsPayload): (number | undefined)[] =>
    payload.findings.map((f) => f.location.line);

  async function scannedOnce(folders?: ScanFolder[]) {
    const scan = setup(folders);
    const done = scan.controller.start();
    scan.run().handlers.batch(grouped(1));
    scan.run().finish({ kind: 'completed', summary });
    await done;
    scan.results.length = 0;
    scan.statuses.length = 0;
    return scan;
  }

  it('keeps the earlier results and sends nothing new while the scan runs', async () => {
    const { controller, run, results, statuses } = await scannedOnce();

    void controller.start();
    run(1).handlers.batch(grouped(2));
    run(1).handlers.progress({ directoriesVisited: 1, filesAnalysed: 1, findingsSoFar: 1 });

    expect(results).toEqual([]);
    expect(lines(controller.results())).toEqual([1]);
    expect(statuses.map((s) => [s.state, s.showingEarlierResults])).toEqual([
      ['running', true],
      ['running', true],
    ]);
  });

  it.each(['complete', 'partial'] as const)(
    'replaces them in one message, before saying the scan is %s',
    async (state) => {
      const { controller, run } = await scannedOnce();
      const sent: unknown[] = [];
      controller.subscribe({
        status: (payload) => sent.push(payload.state),
        results: (payload) => sent.push([payload.reset, lines(payload)]),
      });

      const done = controller.start();
      run(1).handlers.batch(grouped(2));
      run(1).handlers.batch({ findings: [finding(3)], diagnostics: [] });
      run(1).finish({ kind: 'completed', summary: { ...summary, state } });
      await done;

      expect(sent).toEqual(['running', [true, [2, 3]], state]);
      expect(lines(controller.results())).toEqual([2, 3]);
      expect(controller.status().showingEarlierResults).toBeUndefined();
    },
  );

  it('replaces them even when the new scan found less', async () => {
    const { controller, run } = await scannedOnce();

    const done = controller.start();
    run(1).finish({ kind: 'completed', summary });
    await done;

    expect(controller.results().applications).toEqual([]);
    expect(controller.results().findings).toEqual([]);
  });

  it.each<ScanOutcome>([{ kind: 'cancelled' }, { kind: 'failed', diagnostic }])(
    'keeps them, labelled, and drops the new ones when the scan ends as $kind',
    async (outcome) => {
      const { controller, run, results } = await scannedOnce();

      const done = controller.start();
      run(1).handlers.batch(grouped(2));
      run(1).finish(outcome);
      await done;

      expect(results).toEqual([]);
      expect(lines(controller.results())).toEqual([1]);
      expect(controller.status()).toMatchObject({
        state: outcome.kind,
        showingEarlierResults: true,
      });
    },
  );

  it('stays labelled until a scan finishes', async () => {
    const { controller, run } = await scannedOnce();
    const second = controller.start();
    run(1).finish({ kind: 'cancelled' });
    await second;

    const third = controller.start();
    expect(controller.status().showingEarlierResults).toBe(true);
    run(2).handlers.batch(grouped(3));
    run(2).finish({ kind: 'completed', summary });
    await third;

    expect(controller.status().showingEarlierResults).toBeUndefined();
    expect(lines(controller.results())).toEqual([3]);
  });

  it('streams a new scan as before when the last one had nothing to draw', async () => {
    const { controller, run, results } = setup();
    const first = controller.start();
    run().handlers.batch({ findings: [finding(1)], diagnostics: [] });
    run().finish({ kind: 'completed', summary });
    await first;
    results.length = 0;

    void controller.start();
    run(1).handlers.batch({ findings: [finding(2)], diagnostics: [] });

    expect(results.map((r) => [r.reset, lines(r)])).toEqual([
      [true, []],
      [false, [2]],
    ]);
    expect(controller.status()).toEqual({ state: 'running' });
  });

  it('opens files from the results that are showing', async () => {
    const { controller, run, folders } = await scannedOnce();
    folders[0] = { name: 'billing', path: '/work/billing' };

    const done = controller.start();

    expect(controller.results().folderNames).toEqual(['shop']);
    expect(controller.finding(0, sourceFinding(1).id)?.folderPath).toBe('/work/shop');

    run(1).handlers.batch(grouped(2));
    run(1).finish({ kind: 'completed', summary });
    await done;

    expect(controller.results().folderNames).toEqual(['billing']);
    expect(controller.finding(0, sourceFinding(2).id)?.folderPath).toBe('/work/billing');
  });

  it('keeps the earlier results with their own fingerprints until the new ones replace them', async () => {
    const { controller, run } = await scannedOnce();
    const hash = async (): Promise<string | undefined> =>
      (await controller.finding(0, sourceFinding(1).id)?.fingerprint('Orders.cs'))?.hash;
    const first = await hash();

    const done = controller.start();
    run(1).handlers.batch(grouped(2));

    expect(await hash()).toBe(first);

    run(1).finish({ kind: 'completed', summary });
    await done;

    expect(await hash()).not.toBe(first);
  });

  it('forgets everything when no folder is open', async () => {
    const { controller, folders } = await scannedOnce();
    folders.length = 0;

    void controller.start();

    expect(controller.status()).toEqual({ state: 'no_workspace' });
    expect(controller.results().applications).toEqual([]);
    expect(controller.results().findings).toEqual([]);
  });
});

describe('ScanController: when the results are from, and whether they may be out of date (Feature 8)', () => {
  const records = attributionRecords(finding(1).id);
  const grouped = {
    findings: [finding(1)],
    sourceFindings: [sourceFinding(1)],
    diagnostics: [],
    applications: [records.application],
    dependencies: [records.dependency],
    attributions: [records.attribution],
  };
  const failure: Diagnostic = {
    code: 'analyzer.exit_nonzero',
    severity: 'error',
    message: 'Stopped.',
    source: 'extension',
  };
  const FIRST = '2026-12-12T14:30:00Z';
  const SECOND = '2026-12-12T15:45:10Z';

  /** A scan that found something and finished at FIRST. */
  async function scannedOnce() {
    const scan = setup();
    const done = scan.controller.start();
    scan.run().handlers.batch(grouped);
    scan.run().finish({ kind: 'completed', summary });
    await done;
    scan.statuses.length = 0;
    return scan;
  }

  it('says when a scan finished, and nothing about being out of date', async () => {
    const { controller } = await scannedOnce();

    expect(controller.status()).toEqual({ state: 'complete', summary, resultsAt: FIRST });
  });

  it('gives no time while there are no results, and while a first scan runs', () => {
    const { controller } = setup();

    expect(controller.status()).toEqual({ state: 'idle' });
    void controller.start();
    expect(controller.status()).toEqual({ state: 'running' });
  });

  it('keeps the time of the earlier results when a scan fails or is cancelled', async () => {
    const { controller, run, clock, statuses } = await scannedOnce();
    clock.at = SECOND;

    void controller.start();
    expect(controller.status()).toEqual({
      state: 'running',
      resultsAt: FIRST,
      showingEarlierResults: true,
    });
    run(1).finish({ kind: 'failed', diagnostic: failure });
    await Promise.resolve();
    expect(statuses.at(-1)).toEqual({
      state: 'failed',
      diagnostic: failure,
      resultsAt: FIRST,
      showingEarlierResults: true,
    });

    void controller.start();
    run(2).finish({ kind: 'cancelled' });
    await Promise.resolve();
    expect(controller.status()).toEqual({
      state: 'cancelled',
      resultsAt: FIRST,
      showingEarlierResults: true,
    });
  });

  it('takes a new time when a scan replaces the results', async () => {
    const { controller, run, clock } = await scannedOnce();
    clock.at = SECOND;

    const done = controller.start();
    run(1).handlers.batch(grouped);
    run(1).finish({ kind: 'completed', summary });
    await done;

    expect(controller.status()).toEqual({ state: 'complete', summary, resultsAt: SECOND });
  });

  it('dates what a cancelled first scan found, and gives no time when it found nothing', async () => {
    const found = setup();
    const first = found.controller.start();
    found.run().handlers.batch({ findings: [finding(1)], diagnostics: [] });
    found.clock.at = SECOND;
    found.run().finish({ kind: 'cancelled' });
    await first;
    expect(found.controller.status()).toEqual({ state: 'cancelled', resultsAt: SECOND });

    const empty = setup();
    const second = empty.controller.start();
    empty.run().finish({ kind: 'failed', diagnostic: failure });
    await second;
    expect(empty.controller.status()).toEqual({ state: 'failed', diagnostic: failure });
  });

  it('marks results out of date once, however many changes are reported', async () => {
    const { controller, statuses } = await scannedOnce();

    controller.markOutOfDate();
    controller.markOutOfDate();
    controller.markOutOfDate();

    expect(statuses).toEqual([{ state: 'complete', summary, resultsAt: FIRST, outOfDate: true }]);
    expect(controller.status().outOfDate).toBe(true);
  });

  it('does not change the results when it marks them', async () => {
    const { controller, results } = await scannedOnce();
    const before = controller.results();
    results.length = 0;

    controller.markOutOfDate();

    expect(results).toEqual([]);
    expect(controller.results()).toEqual(before);
  });

  it('knows whether the results use a file or a folder, by path, in the folder it was found in', async () => {
    const { controller } = await scannedOnce();

    expect(controller.resultsUse(0, 'appsettings.json')).toBe(true);
    expect(controller.resultsUse(0, 'APPSETTINGS.JSON')).toBe(true);
    expect(controller.resultsUse(0, 'src/Shop.Api')).toBe(true);
    expect(controller.resultsUse(0, 'src/Shop')).toBe(false);
    expect(controller.resultsUse(0, 'Orders.cs')).toBe(true);
    expect(controller.resultsUse(1, 'appsettings.json')).toBe(false);
    expect(controller.resultsUse(0, 'other')).toBe(false);
  });

  it('says nothing is out of date when there are no results', () => {
    const { controller, statuses } = setup();

    controller.markOutOfDate();

    expect(statuses).toEqual([]);
    expect(controller.status()).toEqual({ state: 'idle' });
  });

  it('starts no scan because of a change', async () => {
    const { controller, runs } = await scannedOnce();

    controller.markOutOfDate();

    expect(runs).toHaveLength(1);
  });

  it('clears the mark when a scan replaces the results', async () => {
    const { controller, run, clock } = await scannedOnce();
    controller.markOutOfDate();
    clock.at = SECOND;

    const done = controller.start();
    expect(controller.status()).toEqual({
      state: 'running',
      resultsAt: FIRST,
      outOfDate: true,
      showingEarlierResults: true,
    });
    run(1).handlers.batch(grouped);
    run(1).finish({ kind: 'completed', summary });
    await done;

    expect(controller.status()).toEqual({ state: 'complete', summary, resultsAt: SECOND });
  });

  it('keeps the mark when a refresh fails or is cancelled', async () => {
    const { controller, run } = await scannedOnce();
    controller.markOutOfDate();

    void controller.start();
    run(1).finish({ kind: 'failed', diagnostic: failure });
    await Promise.resolve();
    expect(controller.status()).toMatchObject({
      state: 'failed',
      outOfDate: true,
      resultsAt: FIRST,
    });

    void controller.start();
    run(2).finish({ kind: 'cancelled' });
    await Promise.resolve();
    expect(controller.status()).toMatchObject({ state: 'cancelled', outOfDate: true });
  });

  it('marks the new results when a change was reported while the scan ran', async () => {
    const { controller, run, clock } = await scannedOnce();
    clock.at = SECOND;

    const done = controller.start();
    controller.markOutOfDate();
    run(1).handlers.batch(grouped);
    run(1).finish({ kind: 'completed', summary });
    await done;

    expect(controller.status()).toEqual({
      state: 'complete',
      summary,
      resultsAt: SECOND,
      outOfDate: true,
    });
  });

  it('marks the results of a first scan when a change was reported while it ran', async () => {
    const { controller, run } = setup();

    const done = controller.start();
    controller.markOutOfDate();
    expect(controller.status()).toEqual({ state: 'running' });
    run().handlers.batch(grouped);
    run().finish({ kind: 'completed', summary });
    await done;

    expect(controller.status()).toMatchObject({ state: 'complete', outOfDate: true });
  });

  it('sends a panel that opens later the same time and mark', async () => {
    const { controller } = await scannedOnce();
    controller.markOutOfDate();
    const late: ScanStatusPayload[] = [];
    controller.subscribe({ status: (payload) => late.push(payload), results: () => undefined });

    void controller.start();

    expect(controller.status()).toMatchObject({ resultsAt: FIRST, outOfDate: true });
    expect(late.at(-1)).toMatchObject({ resultsAt: FIRST, outOfDate: true });
  });

  it('forgets the time and the mark when no folder is open', async () => {
    const { controller, folders } = await scannedOnce();
    controller.markOutOfDate();
    folders.length = 0;

    void controller.start();

    expect(controller.status()).toEqual({ state: 'no_workspace' });
    controller.markOutOfDate();
    expect(controller.status()).toEqual({ state: 'no_workspace' });
  });
});

describe('ScanController: asking again, and trying again (Feature 8, FR-004, FR-009)', () => {
  const stopped = (code: string): ScanOutcome => ({
    kind: 'failed',
    diagnostic: { code, severity: 'error', message: 'It stopped.', source: 'extension' },
  });

  it('joins a running scan and starts no second analyzer', async () => {
    const { controller, runs, statuses } = setup();

    const first = controller.start();
    const second = controller.start();
    controller.start().catch(() => undefined);

    expect(runs).toHaveLength(1);
    expect(statuses.at(-1)).toEqual({ state: 'running' });
    runs[0]?.finish({ kind: 'completed', summary });
    await Promise.all([first, second]);
    expect(runs).toHaveLength(1);
  });

  it.each([
    ['the analyzer stopped', stopped('analyzer.exit_nonzero')],
    ['it could not start', stopped('analyzer.start_failed')],
    ['it stalled', stopped('analyzer.timeout')],
    ['its output was malformed', stopped('analyzer.malformed_output')],
    ['it was cancelled', { kind: 'cancelled' } satisfies ScanOutcome],
  ])(
    'scans again after a scan ended because %s, and the new scan can finish',
    async (_, outcome) => {
      const { controller, runs, statuses } = setup();
      const failed = controller.start();
      runs[0]?.finish(outcome);
      await failed;

      const again = controller.start();
      expect(runs).toHaveLength(2);
      expect(runs[1]?.signal.aborted).toBe(false);
      runs[1]?.finish({ kind: 'completed', summary });
      await again;

      expect(statuses.at(-1)).toMatchObject({ state: 'complete' });
      expect(statuses.at(-1)).not.toHaveProperty('showingEarlierResults');
    },
  );

  it('names each outcome the same way every time it happens', async () => {
    const states: string[] = [];
    for (const outcome of [
      { kind: 'completed', summary } as ScanOutcome,
      { kind: 'completed', summary: { ...summary, state: 'partial' } } as ScanOutcome,
      { kind: 'cancelled' } as ScanOutcome,
      stopped('analyzer.exit_nonzero'),
    ]) {
      const { controller, runs } = setup();
      const done = controller.start();
      runs[0]?.finish(outcome);
      await done;
      states.push(controller.status().state);
    }

    expect(states).toEqual(['complete', 'partial', 'cancelled', 'failed']);
  });
});

describe('ScanController: cancelling (Feature 8, FR-011, FR-012)', () => {
  it('ends in one stated outcome when the cancel arrives as the scan finishes', async () => {
    const { controller, run, statuses } = setup();
    const done = controller.start();

    controller.cancel();
    run().finish({ kind: 'completed', summary });
    await done;

    const ended = statuses.filter((s) => s.state !== 'running');
    expect(ended).toHaveLength(1);
    expect(ended[0]?.state).toBe('complete');
  });

  it('ends in one stated outcome when the analyzer stops just as it is cancelled', async () => {
    const { controller, run, statuses } = setup();
    const done = controller.start();

    controller.cancel();
    run().finish({ kind: 'cancelled' });
    run().finish({ kind: 'completed', summary });
    await done;

    expect(statuses.filter((s) => s.state !== 'running').map((s) => s.state)).toEqual([
      'cancelled',
    ]);
  });

  it('discards the partial findings of a cancelled refresh and keeps the earlier results', async () => {
    const records = attributionRecords(finding(1).id);
    const { controller, run, results } = setup();
    const first = controller.start();
    run().handlers.batch({
      findings: [finding(1)],
      diagnostics: [],
      applications: [records.application],
      dependencies: [records.dependency],
      attributions: [records.attribution],
    });
    run().finish({ kind: 'completed', summary });
    await first;
    results.length = 0;

    const again = controller.start();
    run(1).handlers.batch({ findings: [finding(2), finding(3)], diagnostics: [] });
    controller.cancel();
    run(1).finish({ kind: 'cancelled' });
    await again;

    expect(results).toEqual([]);
    expect(controller.results().findings.map((f) => f.location.line)).toEqual([1]);
    expect(controller.status()).toMatchObject({ state: 'cancelled', showingEarlierResults: true });
  });

  it('aborts the analyzer through the signal, and keeps no scan running afterwards', async () => {
    const { controller, run } = setup();
    const done = controller.start();

    controller.cancel();
    expect(run().signal.aborted).toBe(true);
    run().finish({ kind: 'cancelled' });
    await done;

    controller.cancel();
    void controller.start();
    expect(run(1).signal.aborted).toBe(false);
  });
});
