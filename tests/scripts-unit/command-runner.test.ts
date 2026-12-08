import type { SpawnOptions } from 'node:child_process';
import { describe, expect, it } from 'vitest';
import { createCommandRunner, type SpawnFunction } from '../../scripts/lib/command-runner.ts';

describe('command runner', () => {
  it('spawns with shell: false and an argument array', async () => {
    const seen: { command: string; args: readonly string[]; options: SpawnOptions }[] = [];
    const recordingSpawn: SpawnFunction = (command, args, options) => {
      seen.push({ command, args, options });
      throw Object.assign(new Error('stop'), { code: 'ENOENT' });
    };
    await createCommandRunner(recordingSpawn).run('gh', ['api', 'user; rm -rf /']);
    expect(seen).toHaveLength(1);
    expect(seen[0]?.command).toBe('gh');
    expect(seen[0]?.args).toEqual(['api', 'user; rm -rf /']);
    expect(seen[0]?.options.shell).toBe(false);
  });

  it('captures stdout, stderr and the exit code', async () => {
    const result = await createCommandRunner().run(process.execPath, [
      '-e',
      "process.stdout.write('out'); process.stderr.write('err'); process.exit(3)",
    ]);
    expect(result).toEqual({ kind: 'completed', exitCode: 3, stdout: 'out', stderr: 'err' });
  });

  it('writes input to stdin', async () => {
    const result = await createCommandRunner().run(
      process.execPath,
      ['-e', 'process.stdin.pipe(process.stdout)'],
      { input: '{"a":1}' },
    );
    expect(result).toMatchObject({ kind: 'completed', exitCode: 0, stdout: '{"a":1}' });
  });

  it('reports a missing executable as a typed CommandNotFound result', async () => {
    const result = await createCommandRunner().run('outboundlens-no-such-tool-7c1e', ['--version']);
    expect(result).toEqual({ kind: 'not-found', command: 'outboundlens-no-such-tool-7c1e' });
  });
});
