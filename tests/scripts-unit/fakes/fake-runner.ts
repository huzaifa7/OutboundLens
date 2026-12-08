import type {
  CommandResult,
  CommandRunner,
  RunOptions,
} from '../../../scripts/lib/command-runner.ts';

export interface RecordedCall {
  command: string;
  args: readonly string[];
  input?: string;
}

type Responder = CommandResult | ((call: RecordedCall) => CommandResult);

interface Handler {
  command: string;
  argsPrefix: readonly string[];
  responder: Responder;
}

export const ok = (stdout = '', stderr = ''): CommandResult => ({
  kind: 'completed',
  exitCode: 0,
  stdout,
  stderr,
});

export const okJson = (value: unknown): CommandResult => ok(JSON.stringify(value));

export const fail = (exitCode: number, stderr = '', stdout = ''): CommandResult => ({
  kind: 'completed',
  exitCode,
  stdout,
  stderr,
});

export const httpError = (status: number, message = 'error'): CommandResult =>
  fail(1, `gh: ${message} (HTTP ${String(status)})`);

export const notFound = (command: string): CommandResult => ({ kind: 'not-found', command });

/**
 * A scripted CommandRunner. Handlers match on the command and an argument prefix; the most
 * recently registered matching handler wins, so tests can override defaults. Every call is
 * recorded. An unscripted call throws, so tests never silently pass on an unexpected command.
 */
export class FakeRunner implements CommandRunner {
  readonly calls: RecordedCall[] = [];
  private readonly handlers: Handler[] = [];

  on(command: string, argsPrefix: readonly string[], responder: Responder): this {
    this.handlers.push({ command, argsPrefix, responder });
    return this;
  }

  run(command: string, args: readonly string[], options?: RunOptions): Promise<CommandResult> {
    const call: RecordedCall =
      options?.input === undefined ? { command, args } : { command, args, input: options.input };
    this.calls.push(call);
    for (let i = this.handlers.length - 1; i >= 0; i--) {
      const handler = this.handlers[i];
      if (handler === undefined) continue;
      if (handler.command !== command) continue;
      if (handler.argsPrefix.some((arg, index) => args[index] !== arg)) continue;
      const { responder } = handler;
      return Promise.resolve(typeof responder === 'function' ? responder(call) : responder);
    }
    return Promise.reject(new Error(`Unscripted call: ${command} ${args.join(' ')}`));
  }

  /** Calls that change state on GitHub or in the local repository. */
  mutatingCalls(): RecordedCall[] {
    return this.calls.filter((call) => isMutating(call));
  }
}

export function isMutating(call: RecordedCall): boolean {
  const { command, args } = call;
  if (command === 'gh') {
    if (args[0] === 'repo' && args[1] === 'create') return true;
    if (args[0] === 'api') {
      const methodIndex = args.findIndex((a) => a === '--method' || a === '-X');
      const method = methodIndex >= 0 ? (args[methodIndex + 1] ?? 'GET') : 'GET';
      return method.toUpperCase() !== 'GET';
    }
    return false;
  }
  if (command === 'git') {
    return args[0] === 'push' || (args[0] === 'remote' && args[1] !== 'get-url');
  }
  return false;
}
