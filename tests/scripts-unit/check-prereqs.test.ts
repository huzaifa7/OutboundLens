import { describe, expect, it, vi } from 'vitest';
import {
  checkPrerequisites,
  runPrerequisiteCheck,
  type PrerequisiteEnvironment,
} from '../../scripts/check-prereqs.ts';
import { checkNodeVersion, main as checkNodeMain } from '../../scripts/check-node.mjs';
import { fail, FakeRunner, notFound, ok } from './fakes/fake-runner.ts';

const linux: PrerequisiteEnvironment = {
  platform: 'linux',
  nodeVersion: '24.3.0',
  npmUserAgent: 'npm/11.9.0 node/v24.3.0 linux x64',
};
const windows: PrerequisiteEnvironment = { ...linux, platform: 'win32' };

function healthyRunner(): FakeRunner {
  return new FakeRunner()
    .on('git', ['--version'], ok('git version 2.47.1\n'))
    .on('dotnet', ['--version'], ok('10.0.404\n'))
    .on('xvfb-run', ['--help'], ok('Usage: xvfb-run'));
}

const failures = async (runner: FakeRunner, env = linux): Promise<Record<string, string>> =>
  Object.fromEntries(
    (await checkPrerequisites(runner, env)).filter((r) => !r.ok).map((r) => [r.tool, r.message]),
  );

describe('toolchain prerequisites (FR-019a)', () => {
  it('passes when every tool is present at a supported version', async () => {
    expect(await failures(healthyRunner())).toEqual({});
  });

  it('does not require xvfb on Windows', async () => {
    const runner = healthyRunner().on('xvfb-run', ['--help'], notFound('xvfb-run'));
    expect(await failures(runner, windows)).toEqual({});
  });

  it('names a missing Git', async () => {
    const runner = healthyRunner().on('git', ['--version'], notFound('git'));
    expect((await failures(runner))['Git']).toMatch(/Git is not installed.*2\.39/);
  });

  it('names an unsupported Git version', async () => {
    const runner = healthyRunner().on('git', ['--version'], ok('git version 2.30.0'));
    expect((await failures(runner))['Git']).toMatch(/found 2\.30\.0.*2\.39 or later/);
  });

  it('names an unsupported Node.js version', async () => {
    expect(
      (await failures(healthyRunner(), { ...linux, nodeVersion: '22.11.0' }))['Node.js'],
    ).toMatch(/found 22\.11\.0.*24/);
  });

  it('names an unsupported npm version from the npm user agent', async () => {
    const env = { ...linux, npmUserAgent: 'npm/10.8.2 node/v24.3.0 linux x64' };
    expect((await failures(healthyRunner(), env))['npm']).toMatch(/found 10\.8\.2.*11/);
  });

  it('falls back to running npm when there is no npm user agent', async () => {
    const runner = healthyRunner().on('npm', ['--version'], ok('11.9.0\n'));
    expect(await failures(runner, { ...linux, npmUserAgent: undefined })).toEqual({});
  });

  it('names a missing .NET SDK', async () => {
    const runner = healthyRunner().on('dotnet', ['--version'], notFound('dotnet'));
    expect((await failures(runner))['.NET SDK']).toMatch(/\.NET SDK is not installed.*10\.0\.404/);
  });

  it('names a .NET SDK that does not satisfy global.json', async () => {
    const runner = healthyRunner().on(
      'dotnet',
      ['--version'],
      fail(155, 'A compatible .NET SDK was not found.\nRequested SDK version: 10.0.404'),
    );
    expect((await failures(runner))['.NET SDK']).toMatch(/global\.json.*10\.0\.404/);
  });

  it('names a .NET SDK of the wrong major version', async () => {
    const runner = healthyRunner().on('dotnet', ['--version'], ok('11.0.100'));
    expect((await failures(runner))['.NET SDK']).toMatch(/found 11\.0\.100.*10\.0/);
  });

  it('names a missing xvfb on Linux', async () => {
    const runner = healthyRunner().on('xvfb-run', ['--help'], notFound('xvfb-run'));
    expect((await failures(runner))['xvfb']).toMatch(/xvfb-run.*virtual display/);
  });

  it('exits 2 and prints each failure when a prerequisite is missing', async () => {
    const runner = healthyRunner().on('dotnet', ['--version'], notFound('dotnet'));
    const lines: string[] = [];
    const code = await runPrerequisiteCheck(runner, linux, (line) => lines.push(line));
    expect(code).toBe(2);
    expect(lines.join('\n')).toMatch(/FAIL \.NET SDK/);
    expect(lines.join('\n')).toMatch(/docs\/development\.md/);
  });

  it('exits 0 when everything is present', async () => {
    const lines: string[] = [];
    expect(await runPrerequisiteCheck(healthyRunner(), linux, (line) => lines.push(line))).toBe(0);
    expect(lines.every((l) => l.startsWith('OK '))).toBe(true);
  });
});

describe('check-node.mjs bootstrap', () => {
  it('accepts Node.js 24 and later', () => {
    expect(checkNodeVersion('24.0.0')).toBeNull();
    expect(checkNodeVersion('25.1.0')).toBeNull();
  });

  it('exits 2 with a clear message on an older Node.js', () => {
    const exit = vi.fn();
    const error = vi.fn();
    checkNodeMain('22.11.0', exit, error);
    expect(exit).toHaveBeenCalledWith(2);
    expect(error).toHaveBeenCalledWith(
      'Node.js 24 LTS or later is required (found 22.11.0). See docs/development.md.',
    );
  });

  it('does nothing on a supported version', () => {
    const exit = vi.fn();
    checkNodeMain('24.3.0', exit, vi.fn());
    expect(exit).not.toHaveBeenCalled();
  });
});
