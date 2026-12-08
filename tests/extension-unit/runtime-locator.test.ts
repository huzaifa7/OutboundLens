import { describe, expect, it, vi } from 'vitest';
import {
  locateRuntime,
  parseRuntimeVersions,
  type RunResult,
} from '../../src/extension/src/analyzer/runtime-locator.ts';

const listing = (...versions: string[]): Extract<RunResult, { kind: 'exited' }> => ({
  kind: 'exited',
  exitCode: 0,
  stdout: versions
    .map(
      (v) =>
        `Microsoft.NETCore.App ${v} [C:\\Program Files\\dotnet\\shared\\Microsoft.NETCore.App]`,
    )
    .concat('Microsoft.AspNetCore.App 99.0.0 [x]')
    .join('\n'),
});

function deps(configured: string | undefined, result: RunResult) {
  const run = vi.fn(() => Promise.resolve(result));
  return {
    run,
    deps: { configuredPath: () => configured, run, environment: () => ({ PATH: '/bin' }) },
  };
}

describe('runtime locator', () => {
  it('prefers the machine-scoped setting', async () => {
    const { run, deps: d } = deps('/opt/dotnet/dotnet', listing('10.0.15'));

    expect(await locateRuntime(d)).toEqual({
      ok: true,
      command: '/opt/dotnet/dotnet',
      version: '10.0.15',
    });
    expect(run).toHaveBeenCalledWith('/opt/dotnet/dotnet', ['--list-runtimes'], { PATH: '/bin' });
  });

  it('falls back to dotnet on PATH when the setting is empty', async () => {
    const { run, deps: d } = deps('  ', listing('10.0.1'));

    expect(await locateRuntime(d)).toMatchObject({ ok: true, command: 'dotnet' });
    expect(run).toHaveBeenCalledWith('dotnet', ['--list-runtimes'], { PATH: '/bin' });
  });

  it('accepts a newer major runtime (RollForward=Major) and reports the highest', async () => {
    const { deps: d } = deps(undefined, listing('8.0.11', '11.0.2', '10.0.15'));
    expect(await locateRuntime(d)).toMatchObject({ ok: true, version: '11.0.2' });
  });

  it.each<[string, string | undefined, RunResult]>([
    ['the executable is missing', '/nope/dotnet', { kind: 'error', code: 'ENOENT' }],
    ['dotnet is not on PATH', undefined, { kind: 'error', code: 'ENOENT' }],
    ['dotnet fails', undefined, { kind: 'exited', exitCode: 1, stdout: '' }],
    ['only runtimes older than 10 exist', undefined, listing('8.0.11', '9.0.3')],
    ['no runtime is installed', undefined, listing()],
  ])('reports analyzer.runtime_not_found when %s', async (_name, configured, result) => {
    const { deps: d } = deps(configured, result);
    const located = await locateRuntime(d);
    expect(located).toMatchObject({
      ok: false,
      diagnostic: { code: 'analyzer.runtime_not_found', severity: 'error', source: 'extension' },
    });
  });

  it('rejects a relative configured path without running it', async () => {
    const { run, deps: d } = deps('tools/dotnet', listing('10.0.0'));
    expect(await locateRuntime(d)).toMatchObject({ ok: false });
    expect(run).not.toHaveBeenCalled();
  });

  it('parses runtime versions from --list-runtimes', () => {
    expect(parseRuntimeVersions(listing('10.0.0-rc.2.25502.107', '9.0.3').stdout)).toEqual([
      '10.0.0-rc.2.25502.107',
      '9.0.3',
    ]);
  });
});
