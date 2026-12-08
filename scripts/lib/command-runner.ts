import { spawn, type ChildProcess, type SpawnOptions } from 'node:child_process';

/** The result of running an external command. */
export type CommandResult =
  | { kind: 'completed'; exitCode: number; stdout: string; stderr: string }
  | { kind: 'not-found'; command: string };

export interface RunOptions {
  /** Text written to the child's stdin, which is then closed. */
  input?: string;
  cwd?: string;
}

/**
 * Runs external commands (`gh`, `git`, `dotnet` …). All script logic depends on this
 * interface so it can be unit-tested with a scripted fake (research R13).
 */
export interface CommandRunner {
  run(command: string, args: readonly string[], options?: RunOptions): Promise<CommandResult>;
}

export type SpawnFunction = (
  command: string,
  args: readonly string[],
  options: SpawnOptions,
) => ChildProcess;

const defaultSpawn: SpawnFunction = (command, args, options) => spawn(command, args, options);

function isNotFound(error: unknown): boolean {
  return typeof error === 'object' && error !== null && 'code' in error && error.code === 'ENOENT';
}

/** The real runner: never uses a shell, always passes an argument array. */
export function createCommandRunner(spawnFn: SpawnFunction = defaultSpawn): CommandRunner {
  return {
    run(command, args, options = {}) {
      return new Promise<CommandResult>((resolve, reject) => {
        let child: ChildProcess;
        try {
          child = spawnFn(command, args, {
            shell: false,
            windowsHide: true,
            stdio: ['pipe', 'pipe', 'pipe'],
            ...(options.cwd === undefined ? {} : { cwd: options.cwd }),
          });
        } catch (error) {
          if (isNotFound(error)) {
            resolve({ kind: 'not-found', command });
          } else {
            reject(error instanceof Error ? error : new Error(String(error)));
          }
          return;
        }
        let stdout = '';
        let stderr = '';
        let settled = false;
        child.stdout?.setEncoding('utf8').on('data', (chunk: string) => (stdout += chunk));
        child.stderr?.setEncoding('utf8').on('data', (chunk: string) => (stderr += chunk));
        child.on('error', (error) => {
          if (settled) return;
          settled = true;
          if (isNotFound(error)) {
            resolve({ kind: 'not-found', command });
          } else {
            reject(error);
          }
        });
        child.on('close', (code) => {
          if (settled) return;
          settled = true;
          resolve({ kind: 'completed', exitCode: code ?? 1, stdout, stderr });
        });
        child.stdin?.on('error', () => {
          // The child may exit before reading stdin; the exit code reports the outcome.
        });
        child.stdin?.end(options.input ?? '');
      });
    },
  };
}
