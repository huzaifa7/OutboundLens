import { afterEach, describe, expect, it, vi } from 'vitest';
import type {
  AnalyzerRequest,
  ConfigurationFinding,
  ScanBatch,
  ScanProgress,
  ScanSummary,
  SourceFinding,
} from '@outboundlens/contracts';
import {
  AnalyzerClient,
  type ScanOutcome,
} from '../../src/extension/src/analyzer/analyzer-client.ts';
import type { RuntimeLocation } from '../../src/extension/src/analyzer/runtime-locator.ts';
import { Logger } from '../../src/extension/src/logging/logger.ts';
import { createRedactor } from '../../src/extension/src/logging/redactor.ts';
import { attributionRecords } from './fakes/attribution-records.ts';
import { FakeChild } from './fakes/fake-child.ts';

const ID = '6f1c2b4e-8a1d-4a53-9a0e-2d6f0e7b9c11';
const OTHER_ID = '00000000-0000-4000-8000-000000000000';
const FOLDER = '/home/dev/secret-shop';

const finding: ConfigurationFinding = {
  id: '0123456789abcdef0123456789abcdef',
  status: 'confirmed',
  kind: 'web_address',
  label: 'orders.invalid',
  maskedValue: 'https://orders.invalid',
  location: { filePath: 'src/Api/appsettings.json', line: 3, column: 5 },
  workspaceFolder: 0,
  configKeyPath: 'OrdersApi:BaseUrl',
  isLocal: false,
  isGitIgnored: false,
};

const sourceFinding: SourceFinding = {
  id: '1123456789abcdef0123456789abcdef',
  status: 'confirmed',
  category: 'http-api',
  literalType: 'web_address',
  label: 'orders.invalid',
  maskedValue: 'https://orders.invalid',
  patternId: 'http.baseAddress',
  api: 'HttpClient.BaseAddress',
  location: { filePath: 'src/Api/Orders.cs', line: 3, column: 5 },
  workspaceFolder: 0,
  isLocal: false,
  isGitIgnored: false,
};

const progress: ScanProgress = { directoriesVisited: 2, filesAnalysed: 1, findingsSoFar: 1 };

const summary: ScanSummary = {
  state: 'complete',
  configFilesFound: 1,
  filesAnalysed: 1,
  filesSkipped: 0,
  filesFailed: 0,
  findingCount: 1,
  diagnosticCount: 0,
  durationMs: 12,
};

const line = (body: object, id = ID): string =>
  `${JSON.stringify({ protocolVersion: '1.8', id, ...body })}\n`;

const batchLine = line({ batch: { findings: [finding], diagnostics: [] } });
const progressLine = line({ progress });
const resultLine = line({ result: summary });

function harness(
  onRequest: (child: FakeChild, lines: string[]) => void,
  runtime: RuntimeLocation = { ok: true, command: '/opt/dotnet/dotnet', version: '10.0.15' },
) {
  const children: FakeChild[] = [];
  const logs: string[] = [];
  const push = (text: string): void => {
    logs.push(text);
  };
  const killTree = vi.fn();
  const client = new AnalyzerClient({
    analyzerPath: '/ext/dist/analyzer/OutboundLens.Analyzer.dll',
    cwd: '/ext',
    spawn: () => {
      const child = new FakeChild(onRequest);
      children.push(child);
      return child;
    },
    killTree,
    locateRuntime: () => Promise.resolve(runtime),
    environment: () => ({ PATH: '/usr/bin' }),
    logger: new Logger(
      { trace: push, debug: push, info: push, warn: push, error: push },
      createRedactor(),
    ),
    newId: () => ID,
  });
  const received: { progress: ScanProgress[]; batches: ScanBatch[] } = {
    progress: [],
    batches: [],
  };
  const scan = (signal?: AbortSignal): Promise<ScanOutcome> =>
    client.scan(
      [FOLDER],
      {
        progress: (p) => received.progress.push(p),
        batch: (b) => received.batches.push(b),
      },
      signal,
    );
  return { scan, client, children, killTree, logs, received };
}

const output =
  (...chunks: string[]) =>
  (child: FakeChild): void => {
    for (const chunk of chunks) child.stdout(chunk);
    child.close(0);
  };

function expectFailure(outcome: ScanOutcome, code: string): void {
  expect(outcome.kind).toBe('failed');
  if (outcome.kind === 'failed') expect(outcome.diagnostic.code).toBe(code);
}

describe('AnalyzerClient.scan', () => {
  it('sends the folder paths in a scanWorkspace request', async () => {
    const h = harness(output(resultLine.replace('"findingCount":1', '"findingCount":0')));
    await h.scan();

    const request = JSON.parse(h.children[0]?.written.join('') ?? '') as AnalyzerRequest;
    expect(request).toEqual({
      protocolVersion: '1.8',
      id: ID,
      method: 'scanWorkspace',
      params: { workspaceFolders: [{ path: FOLDER }] },
    });
    expect(h.children[0]?.inputEnded).toBe(true);
  });

  it('passes on progress and batches, then completes with the summary', async () => {
    const h = harness(output(batchLine, progressLine, resultLine));

    await expect(h.scan()).resolves.toEqual({ kind: 'completed', summary });

    expect(h.received.progress).toEqual([progress]);
    expect(h.received.batches).toEqual([{ findings: [finding], diagnostics: [] }]);
    expect(h.killTree).not.toHaveBeenCalled();
  });

  it('counts source findings as well as configuration findings', async () => {
    const batch = { findings: [finding], sourceFindings: [sourceFinding], diagnostics: [] };
    const h = harness(output(line({ batch }), line({ result: { ...summary, findingCount: 2 } })));

    await expect(h.scan()).resolves.toMatchObject({ kind: 'completed' });
    expect(h.received.batches).toEqual([batch]);
  });

  it('fails as malformed output when source findings are missing from the count', async () => {
    const batch = { findings: [finding], sourceFindings: [sourceFinding], diagnostics: [] };
    const h = harness(output(line({ batch }), resultLine));

    expectFailure(await h.scan(), 'analyzer.malformed_output');
  });

  it('copes with lines split across chunks', async () => {
    const all = batchLine + resultLine;
    const h = harness(output(all.slice(0, 40), all.slice(40, 90), all.slice(90)));

    await expect(h.scan()).resolves.toMatchObject({ kind: 'completed' });
  });

  it.each<[string, string[]]>([
    ['a line that is not JSON', ['nonsense\n']],
    ['a notification that fails its schema', [line({ progress: { directoriesVisited: -1 } })]],
    [
      'a finding with an unknown property',
      [line({ batch: { findings: [{ ...finding, rawValue: 'x' }], diagnostics: [] } })],
    ],
    ['a response that fails its schema', [line({ result: { state: 'done' } })]],
    ['a health result', [line({ result: { status: 'ok' } })]],
    ['a notification with another id', [line({ progress }, OTHER_ID)]],
    ['a response with another id', [line({ result: summary }, OTHER_ID)]],
    ['a notification after the response', [batchLine, resultLine, progressLine]],
    ['a second response', [batchLine, resultLine, resultLine]],
    ['fewer findings than the summary counts', [resultLine]],
    ['more findings than the summary counts', [batchLine, batchLine, resultLine]],
    [
      'fewer diagnostics than the summary counts',
      [batchLine, line({ result: { ...summary, diagnosticCount: 1 } })],
    ],
  ])('fails as malformed output and kills the process for %s', async (_name, chunks) => {
    const h = harness(output(...chunks));

    expectFailure(await h.scan(), 'analyzer.malformed_output');
    expect(h.killTree).toHaveBeenCalledWith(4242);
  });

  it('passes nothing on after a bad line', async () => {
    const h = harness(output('nonsense\n', batchLine));

    await h.scan();

    expect(h.received.batches).toEqual([]);
  });

  it('reports an incompatible protocol major version', async () => {
    const h = harness(output(`${JSON.stringify({ protocolVersion: '2.0', id: ID })}\n`));

    expectFailure(await h.scan(), 'analyzer.protocol_mismatch');
  });

  it.each([
    ['method_not_found', 'analyzer.protocol_mismatch'],
    ['internal_error', 'analyzer.exit_nonzero'],
  ])('maps the analyzer error %s to %s', async (code, expected) => {
    const h = harness(output(line({ error: { code, message: 'No.' } })));

    expectFailure(await h.scan(), expected);
  });

  it('fails when the process exits without a response, keeping what arrived', async () => {
    const h = harness(output(batchLine));

    expectFailure(await h.scan(), 'analyzer.exit_nonzero');
    expect(h.received.batches).toHaveLength(1);
  });

  it('fails when the process exits non-zero or cannot start', async () => {
    const crashed = harness((child) => {
      child.close(1);
    });
    expectFailure(await crashed.scan(), 'analyzer.exit_nonzero');

    const unstartable = harness((child) => {
      child.fail('ENOENT');
    });
    expectFailure(await unstartable.scan(), 'analyzer.start_failed');
  });

  it('reports a missing runtime without starting anything', async () => {
    const diagnostic = {
      code: 'analyzer.runtime_not_found',
      severity: 'error' as const,
      message: 'No runtime.',
      source: 'extension' as const,
    };
    const h = harness(output(), { ok: false, diagnostic });

    expectFailure(await h.scan(), 'analyzer.runtime_not_found');
    expect(h.children).toEqual([]);
  });

  it.each([
    ['a completed scan', [batchLine, progressLine, resultLine]],
    ['a failed scan', [batchLine, '{"label":"orders.invalid","path":"appsettings.json"}\n']],
  ])('logs no paths, keys or values for %s', async (_name, chunks) => {
    const h = harness(output(...chunks));

    await h.scan();

    const logged = h.logs.join('\n');
    expect(logged).toContain('analyzer.scan');
    for (const forbidden of ['secret-shop', 'appsettings', 'OrdersApi', 'orders.invalid']) {
      expect(logged).not.toContain(forbidden);
    }
  });
});

describe('AnalyzerClient.scan attribution', () => {
  const { application, reviewProject, dependency, attribution, unassigned } = attributionRecords(
    finding.id,
  );
  const batch = (records: object): string =>
    line({ batch: { findings: [], diagnostics: [], ...records } });
  const counted = (applicationCount: number): string =>
    line({ result: { ...summary, applicationCount } });

  it('delivers the attribution records', async () => {
    const records = {
      applications: [application],
      reviewProjects: [reviewProject],
      dependencies: [dependency],
      attributions: [attribution],
      unassigned: [unassigned],
    };
    const h = harness(output(batchLine, batch(records), counted(1)));

    await expect(h.scan()).resolves.toMatchObject({ kind: 'completed' });
    expect(h.received.batches[1]).toMatchObject(records);
  });

  it('accepts records that refer to something earlier in the same batch', async () => {
    const records = {
      applications: [application],
      dependencies: [dependency],
      attributions: [attribution],
    };
    const h = harness(output(batchLine, batch(records), counted(1)));

    await expect(h.scan()).resolves.toMatchObject({ kind: 'completed' });
  });

  const known = batch({ applications: [application], dependencies: [dependency] });
  const missing = 'f'.repeat(32);

  it.each<[string, string[]]>([
    [
      'an attribution naming an application that was not sent',
      [batchLine, known, batch({ attributions: [{ ...attribution, applicationId: missing }] })],
    ],
    [
      'an attribution naming a dependency that was not sent',
      [batchLine, known, batch({ attributions: [{ ...attribution, dependencyId: missing }] })],
    ],
    [
      'an attribution naming a finding that was not sent',
      [batchLine, known, batch({ attributions: [{ ...attribution, findingIds: [missing] }] })],
    ],
    [
      'an unassigned record naming a dependency that was not sent',
      [batchLine, known, batch({ unassigned: [{ ...unassigned, dependencyId: missing }] })],
    ],
    [
      'an unassigned record naming a finding that was not sent',
      [batchLine, known, batch({ unassigned: [{ ...unassigned, findingIds: [missing] }] })],
    ],
    ['an application count that does not match', [batchLine, known, counted(2)]],
    ['applications without an application count', [batchLine, known, resultLine]],
  ])('fails as malformed output for %s', async (_name, chunks) => {
    const h = harness(output(...chunks));

    expectFailure(await h.scan(), 'analyzer.malformed_output');
  });
});

/** An analyzer that says nothing until the test makes it. */
const silent = (): void => undefined;

describe('AnalyzerClient.scan cancellation', () => {
  it('says which analyzer process was started, so that a test can check none is left', async () => {
    const h = harness(output(batchLine));
    expect(h.client.lastProcessId()).toBeUndefined();

    await h.scan();

    expect(h.client.lastProcessId()).toBe(4242);
  });

  it('kills the process tree and keeps what had arrived', async () => {
    const h = harness((child) => {
      child.stdout(batchLine);
    });
    const abort = new AbortController();
    const outcome = h.scan(abort.signal);
    await vi.waitFor(() => {
      expect(h.received.batches).toHaveLength(1);
    });

    abort.abort();

    await expect(outcome).resolves.toEqual({ kind: 'cancelled' });
    expect(h.killTree).toHaveBeenCalledWith(4242);
  });

  it('passes nothing on after cancelling', async () => {
    const h = harness(silent);
    const abort = new AbortController();
    const outcome = h.scan(abort.signal);
    await vi.waitFor(() => {
      expect(h.children).toHaveLength(1);
    });

    abort.abort();
    h.children[0]?.stdout(batchLine).close(null);

    await expect(outcome).resolves.toEqual({ kind: 'cancelled' });
    expect(h.received.batches).toEqual([]);
  });

  it('starts nothing if cancelled before the process starts', async () => {
    const h = harness(silent);
    const abort = new AbortController();
    abort.abort();

    await expect(h.scan(abort.signal)).resolves.toEqual({ kind: 'cancelled' });
    expect(h.children).toEqual([]);
  });
});

describe('AnalyzerClient.scan timeouts', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  async function started(): Promise<{
    h: ReturnType<typeof harness>;
    outcome: Promise<ScanOutcome>;
  }> {
    vi.useFakeTimers();
    const h = harness(silent);
    const outcome = h.scan();
    await vi.advanceTimersByTimeAsync(0);
    return { h, outcome };
  }

  it('stops an analyzer that has sent nothing for 30 s', async () => {
    const { h, outcome } = await started();

    await vi.advanceTimersByTimeAsync(29_999);
    expect(h.killTree).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);

    expectFailure(await outcome, 'analyzer.timeout');
    expect(h.killTree).toHaveBeenCalledWith(4242);
  });

  it('waits another 30 s after each output', async () => {
    const { h, outcome } = await started();

    for (let i = 0; i < 4; i++) {
      await vi.advanceTimersByTimeAsync(20_000);
      h.children[0]?.stdout(progressLine);
    }
    expect(h.killTree).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(30_000);

    expectFailure(await outcome, 'analyzer.timeout');
  });

  it('stops a scan that is still going after 10 minutes', async () => {
    const { h, outcome } = await started();

    for (let elapsed = 20_000; elapsed < 600_000; elapsed += 20_000) {
      await vi.advanceTimersByTimeAsync(20_000);
      h.children[0]?.stdout(progressLine);
    }
    expect(h.killTree).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(20_000);

    expectFailure(await outcome, 'analyzer.timeout');
    expect(h.killTree).toHaveBeenCalledTimes(1);
  });

  it('says which limit was hit', async () => {
    const { outcome } = await started();
    await vi.advanceTimersByTimeAsync(30_000);

    const result = await outcome;

    expect(result.kind === 'failed' && result.diagnostic.message).toContain('30 seconds');
  });
});
