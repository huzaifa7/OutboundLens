import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { validateDiagnostic, type AnalyzerRequest, type Diagnostic } from '@outboundlens/contracts';
import {
  ANALYZER_TIMEOUT_MS,
  AnalyzerClient,
  type HealthOutcome,
} from '../../src/extension/src/analyzer/analyzer-client.ts';
import type { RuntimeLocation } from '../../src/extension/src/analyzer/runtime-locator.ts';
import { Logger } from '../../src/extension/src/logging/logger.ts';
import { createRedactor } from '../../src/extension/src/logging/redactor.ts';
import { FakeChild } from './fakes/fake-child.ts';

const CANARY = 'OUTBOUNDLENS_CANARY_SECRET_9f3c';
const ID = '6f1c2b4e-8a1d-4a53-9a0e-2d6f0e7b9c11';

const health = {
  status: 'ok',
  placeholder: true,
  analyzerVersion: '0.1.0',
  runtimeVersion: '10.0.15',
  supportedProtocolVersions: ['1.0'],
  capabilities: [],
};

function respond(body: object): (child: FakeChild, lines: string[]) => void {
  return (child, lines) => {
    const request = JSON.parse(lines[0] ?? '{}') as AnalyzerRequest;
    child
      .stdout(`${JSON.stringify({ protocolVersion: '1.0', id: request.id, ...body })}\n`)
      .close(0);
  };
}

interface Harness {
  client: AnalyzerClient;
  children: FakeChild[];
  spawn: ReturnType<typeof vi.fn>;
  killTree: ReturnType<typeof vi.fn>;
  logs: string[];
}

function harness(
  onRequest: (child: FakeChild, lines: string[]) => void,
  runtime: RuntimeLocation = { ok: true, command: '/opt/dotnet/dotnet', version: '10.0.15' },
): Harness {
  const children: FakeChild[] = [];
  const logs: string[] = [];
  const push = (line: string): void => {
    logs.push(line);
  };
  const spawn = vi.fn(() => {
    const child = new FakeChild(onRequest);
    children.push(child);
    return child;
  });
  const killTree = vi.fn();
  const client = new AnalyzerClient({
    analyzerPath: '/ext/dist/analyzer/OutboundLens.Analyzer.dll',
    cwd: '/ext',
    spawn,
    killTree,
    locateRuntime: () => Promise.resolve(runtime),
    environment: () => ({ PATH: '/usr/bin', DOTNET_NOLOGO: '1' }),
    logger: new Logger(
      { trace: push, debug: push, info: push, warn: push, error: push },
      createRedactor({ environmentValues: [CANARY] }),
    ),
    newId: () => ID,
  });
  return { client, children, spawn, killTree, logs };
}

function expectDiagnostic(outcome: HealthOutcome, code: string): Diagnostic {
  expect(outcome.ok).toBe(false);
  if (outcome.ok) throw new Error('unreachable');
  expect(outcome.diagnostic.code).toBe(code);
  expect(validateDiagnostic(outcome.diagnostic)).toBe(true);
  expect(outcome.diagnostic.message).not.toContain(CANARY);
  return outcome.diagnostic;
}

describe('AnalyzerClient', () => {
  it('returns the HealthResult for a valid response', async () => {
    const h = harness(respond({ result: health }));

    const outcome = await h.client.health();

    expect(outcome).toMatchObject({ ok: true, health });
    expect(h.spawn).toHaveBeenCalledWith(
      '/opt/dotnet/dotnet',
      ['/ext/dist/analyzer/OutboundLens.Analyzer.dll'],
      { cwd: '/ext', env: { PATH: '/usr/bin', DOTNET_NOLOGO: '1' } },
    );
    const child = h.children[0];
    expect(child?.inputEnded).toBe(true);
    expect(JSON.parse(child?.written.join('') ?? '')).toEqual({
      protocolVersion: '1.3',
      id: ID,
      method: 'health',
      params: {},
    });
  });

  it('passes a runtime_not_found diagnostic through without spawning', async () => {
    const diagnostic: Diagnostic = {
      code: 'analyzer.runtime_not_found',
      severity: 'error',
      message: 'Install .NET 10.',
      source: 'extension',
    };
    const h = harness(respond({ result: health }), { ok: false, diagnostic });

    expectDiagnostic(await h.client.health(), 'analyzer.runtime_not_found');
    expect(h.spawn).not.toHaveBeenCalled();
  });

  it('maps a spawn error to analyzer.start_failed with the OS error code', async () => {
    const h = harness((child) => child.fail('EACCES'));

    const diagnostic = expectDiagnostic(await h.client.health(), 'analyzer.start_failed');
    expect(diagnostic.message).toContain('EACCES');
  });

  it('maps a synchronous spawn exception to analyzer.start_failed', async () => {
    const h = harness(() => undefined);
    h.spawn.mockImplementation(() => {
      throw Object.assign(new Error(`spawn ${CANARY}`), { code: 'EINVAL' });
    });

    expectDiagnostic(await h.client.health(), 'analyzer.start_failed');
    expect(h.logs.join('\n')).not.toContain(CANARY);
  });

  it.each([
    ['a non-zero exit', (child: FakeChild) => child.close(3)],
    ['an exit without a response', (child: FakeChild) => child.close(0)],
    ['a signal exit', (child: FakeChild) => child.close(null)],
  ])('maps %s to analyzer.exit_nonzero', async (_name, script) => {
    const h = harness(script);
    expectDiagnostic(await h.client.health(), 'analyzer.exit_nonzero');
  });

  it('reports exit_nonzero even after a valid response when the exit code is non-zero', async () => {
    const h = harness((child) =>
      child
        .stdout(`${JSON.stringify({ protocolVersion: '1.0', id: ID, result: health })}\n`)
        .close(1),
    );
    expectDiagnostic(await h.client.health(), 'analyzer.exit_nonzero');
  });

  describe('timeouts', () => {
    beforeEach(() => {
      vi.useFakeTimers();
    });
    afterEach(() => {
      vi.useRealTimers();
    });

    it('kills the process tree after 15 s and reports analyzer.timeout', async () => {
      const h = harness(() => undefined);

      const pending = h.client.health();
      await vi.advanceTimersByTimeAsync(ANALYZER_TIMEOUT_MS - 1);
      expect(h.killTree).not.toHaveBeenCalled();
      await vi.advanceTimersByTimeAsync(1);

      expectDiagnostic(await pending, 'analyzer.timeout');
      expect(ANALYZER_TIMEOUT_MS).toBe(15_000);
      expect(h.killTree).toHaveBeenCalledWith(4242);
    });
  });

  it.each([
    ['non-JSON output', (child: FakeChild) => child.stdout(`not json ${CANARY}\n`).close(0)],
    [
      'a response that fails the schema',
      (child: FakeChild) =>
        child
          .stdout(
            `${JSON.stringify({ protocolVersion: '1.0', id: ID, result: { ...health, placeholder: false } })}\n`,
          )
          .close(0),
    ],
    [
      'a response for another id',
      (child: FakeChild) =>
        child
          .stdout(
            `${JSON.stringify({ protocolVersion: '1.0', id: '00000000-0000-4000-8000-000000000000', result: health })}\n`,
          )
          .close(0),
    ],
    [
      'a second stdout line',
      (child: FakeChild) =>
        child
          .stdout(
            `${JSON.stringify({ protocolVersion: '1.0', id: ID, result: health })}\n{"extra":1}\n`,
          )
          .close(0),
    ],
    ['an oversize line', (child: FakeChild) => child.stdout('x'.repeat(1024 * 1024 + 1)).close(0)],
  ])('maps %s to analyzer.malformed_output and never logs the payload', async (_name, script) => {
    const h = harness(script);

    expectDiagnostic(await h.client.health(), 'analyzer.malformed_output');
    expect(h.logs.join('\n')).not.toContain(CANARY);
    expect(h.logs.join('\n')).not.toContain('not json');
  });

  it('maps a response with another major version to analyzer.protocol_mismatch', async () => {
    const h = harness((child) =>
      child
        .stdout(`${JSON.stringify({ protocolVersion: '2.0', id: ID, result: health })}\n`)
        .close(0),
    );
    expectDiagnostic(await h.client.health(), 'analyzer.protocol_mismatch');
  });

  it('maps an unsupported_protocol_version error to analyzer.protocol_mismatch', async () => {
    const h = harness(
      respond({
        error: {
          code: 'unsupported_protocol_version',
          message: 'Not supported.',
          data: { supportedVersions: ['2.0'] },
        },
      }),
    );
    expectDiagnostic(await h.client.health(), 'analyzer.protocol_mismatch');
  });

  it('logs both the highest runtime found and the runtime the analyzer reports running on', async () => {
    const h = harness(respond({ result: health }), {
      ok: true,
      command: '/opt/dotnet/dotnet',
      version: '11.0.0',
    });

    expect((await h.client.health()).ok).toBe(true);
    const line = h.logs.find((l) => l.startsWith('analyzer.health '));
    expect(line).toContain('"highestRuntimeFound":"11.0.0"');
    expect(line).toContain('"analyzerRuntime":"10.0.15"');
  });

  it('forwards stderr log lines through the redactor', async () => {
    const h = harness((child, lines) => {
      child.stderr(
        `${JSON.stringify({ ts: 't', level: 'info', event: 'analyzer.started', fields: { token: CANARY } })}\n`,
      );
      child.stderr(`raw ${CANARY}\n`);
      respond({ result: health })(child, lines);
    });

    expect((await h.client.health()).ok).toBe(true);
    const output = h.logs.join('\n');
    expect(output).toContain('analyzer.started');
    expect(output).not.toContain(CANARY);
  });
});
