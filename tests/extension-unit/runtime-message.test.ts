import { describe, expect, it } from 'vitest';
import {
  analyzerDiagnostic,
  REQUIREMENTS_URL,
} from '../../src/extension/src/analyzer/diagnostics.ts';
import { locateRuntime, type RunResult } from '../../src/extension/src/analyzer/runtime-locator.ts';

/** What a user without the .NET runtime is told (Feature 10, spec FR-010). */

const run =
  (result: RunResult) =>
  (configured?: string): Promise<Awaited<ReturnType<typeof locateRuntime>>> =>
    locateRuntime({
      configuredPath: () => configured,
      run: () => Promise.resolve(result),
      environment: () => ({}),
    });

const onlyOld: RunResult = {
  kind: 'exited',
  exitCode: 0,
  stdout: 'Microsoft.NETCore.App 8.0.11 [x]',
};

describe('the message when the runtime cannot be used', () => {
  it.each<[string, RunResult, string | undefined]>([
    ['dotnet is not found', { kind: 'error', code: 'ENOENT' }, undefined],
    ['only an older runtime is installed', onlyOld, undefined],
    ['dotnet fails', { kind: 'exited', exitCode: 1, stdout: '' }, undefined],
    ['the setting is not an absolute path', onlyOld, 'dotnet'],
  ])('when %s: names the runtime, the setting and where to read more', async (_, result, path) => {
    const location = await run(result)(path);
    expect(location.ok).toBe(false);
    if (location.ok) return;
    const { message } = location.diagnostic;
    expect(message).toContain('.NET 10');
    expect(message).toContain('runtime');
    expect(message).toContain('outboundLens.dotnetPath');
    expect(message).toContain(REQUIREMENTS_URL);
    expect(message.length).toBeLessThanOrEqual(500);
  });

  it('points at the requirements section of the listing page', () => {
    expect(REQUIREMENTS_URL).toBe(
      'https://github.com/huzaifa7/OutboundLens/blob/main/src/extension/README.md#requirements',
    );
  });

  it('leaves the other messages as they were', () => {
    expect(analyzerDiagnostic('analyzer.start_failed').message).not.toContain(REQUIREMENTS_URL);
  });
});
