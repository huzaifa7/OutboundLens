import { spawn, type ChildProcess } from 'node:child_process';

/** The parts of a child process the analyzer client uses; a fake implements it in unit tests. */
export interface ChildProcessLike {
  readonly pid: number | undefined;
  write(data: string): void;
  endInput(): void;
  onStdout(listener: (chunk: Uint8Array) => void): void;
  onStderr(listener: (chunk: Uint8Array) => void): void;
  onError(listener: (error: { code?: string | undefined }) => void): void;
  onClose(listener: (exitCode: number | null) => void): void;
}

export interface SpawnOptions {
  cwd: string;
  env: Record<string, string>;
}

export type SpawnProcess = (
  command: string,
  args: readonly string[],
  options: SpawnOptions,
) => ChildProcessLike;

function adapt(child: ChildProcess): ChildProcessLike {
  // A write after the child has gone surfaces as an 'error' on stdin; the close event reports the outcome.
  child.stdin?.on('error', () => undefined);
  return {
    pid: child.pid,
    write: (data) => {
      child.stdin?.write(data);
    },
    endInput: () => {
      child.stdin?.end();
    },
    onStdout: (listener) => {
      child.stdout?.on('data', listener);
    },
    onStderr: (listener) => {
      child.stderr?.on('data', listener);
    },
    onError: (listener) => {
      child.on('error', (error: NodeJS.ErrnoException) => {
        listener({ code: error.code });
      });
    },
    onClose: (listener) => {
      child.on('close', (code: number | null) => {
        listener(code);
      });
    },
  };
}

/**
 * Starts a process with `shell: false`, an argument array and an explicit environment. On POSIX the
 * child leads its own process group so the whole tree can be killed on timeout.
 */
export const spawnProcess: SpawnProcess = (command, args, options) =>
  adapt(
    spawn(command, [...args], {
      cwd: options.cwd,
      env: options.env,
      shell: false,
      windowsHide: true,
      detached: process.platform !== 'win32',
      stdio: ['pipe', 'pipe', 'pipe'],
    }),
  );

/** Kills a process and all its descendants. */
export function killProcessTree(pid: number): void {
  if (process.platform === 'win32') {
    const killer = spawn('taskkill', ['/pid', String(pid), '/T', '/F'], {
      shell: false,
      windowsHide: true,
      stdio: 'ignore',
    });
    killer.on('error', () => undefined);
    return;
  }
  try {
    process.kill(-pid, 'SIGKILL');
  } catch {
    try {
      process.kill(pid, 'SIGKILL');
    } catch {
      // Already exited.
    }
  }
}

export type RunResult =
  | { kind: 'exited'; exitCode: number | null; stdout: string }
  | { kind: 'error'; code?: string | undefined };

/** Runs a short command to completion and collects stdout (bounded), for runtime discovery. */
export function runToCompletion(
  command: string,
  args: readonly string[],
  env: Record<string, string>,
  timeoutMs = 10_000,
): Promise<RunResult> {
  return new Promise((resolve) => {
    let child: ChildProcess;
    try {
      child = spawn(command, [...args], {
        env,
        shell: false,
        windowsHide: true,
        timeout: timeoutMs,
      });
    } catch (error) {
      resolve({ kind: 'error', code: (error as NodeJS.ErrnoException).code });
      return;
    }
    let stdout = '';
    child.stdout?.setEncoding('utf8');
    child.stdout?.on('data', (chunk: string) => {
      if (stdout.length < 64 * 1024) stdout += chunk;
    });
    child.on('error', (error: NodeJS.ErrnoException) => {
      resolve({ kind: 'error', code: error.code });
    });
    child.on('close', (exitCode: number | null) => {
      resolve({ kind: 'exited', exitCode, stdout });
    });
  });
}
