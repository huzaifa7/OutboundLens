import { randomUUID } from 'node:crypto';
import {
  PROTOCOL_VERSION,
  protocolMajor,
  validateAnalyzerResponse,
  type AnalyzerRequest,
  type Diagnostic,
  type HealthResult,
} from '@outboundlens/contracts';
import type { Logger } from '../logging/logger.ts';
import type { ChildProcessLike, SpawnProcess } from './child-process.ts';
import { analyzerDiagnostic, type AnalyzerDiagnosticCode } from './diagnostics.ts';
import { NdjsonDecoder } from './ndjson.ts';
import type { RuntimeLocation } from './runtime-locator.ts';

/** The analyzer is killed (with its process tree) if it has not finished within this time (FR-026). */
export const ANALYZER_TIMEOUT_MS = 15_000;

export type HealthOutcome =
  { ok: true; health: HealthResult; durationMs: number } | { ok: false; diagnostic: Diagnostic };

export interface AnalyzerClientOptions {
  /** Absolute path of OutboundLens.Analyzer.dll inside the extension. */
  analyzerPath: string;
  /** The working directory: the extension directory, never the workspace. */
  cwd: string;
  spawn: SpawnProcess;
  killTree: (pid: number) => void;
  locateRuntime: () => Promise<RuntimeLocation>;
  /** The allow-listed child environment (environment.ts). */
  environment: () => Record<string, string>;
  logger: Logger;
  timeoutMs?: number;
  newId?: () => string;
  now?: () => number;
}

/**
 * Runs one analyzer request per process (contracts/analyzer-protocol.md, Transport) and maps every
 * failure to an actionable diagnostic (FR-026). Responses are validated with the contract validators;
 * their content is never logged.
 */
export class AnalyzerClient {
  private readonly options: AnalyzerClientOptions;

  constructor(options: AnalyzerClientOptions) {
    this.options = options;
  }

  async health(): Promise<HealthOutcome> {
    const { logger } = this.options;
    const now = this.options.now ?? (() => performance.now());
    const started = now();
    const runtime = await this.options.locateRuntime();
    if (!runtime.ok) {
      logger.warn('analyzer.health_failed', { code: runtime.diagnostic.code, reason: 'runtime' });
      return { ok: false, diagnostic: runtime.diagnostic };
    }

    const id = (this.options.newId ?? randomUUID)();
    const outcome = await this.exchange(runtime.command, {
      protocolVersion: PROTOCOL_VERSION,
      id,
      method: 'health',
      params: {},
    });
    const durationMs = Math.round(now() - started);
    if (outcome.ok) {
      logger.info('analyzer.health', {
        requestId: id,
        outcome: 'ok',
        durationMs,
        // The locator picks the highest .NET 10+ runtime installed, but roll-forward runs the
        // analyzer on the lowest compatible one, which the analyzer reports itself.
        highestRuntimeFound: runtime.version,
        analyzerRuntime: outcome.health.runtimeVersion,
      });
      return { ok: true, health: outcome.health, durationMs };
    }
    logger.warn('analyzer.health_failed', {
      requestId: id,
      code: outcome.diagnostic.code,
      reason: outcome.reason,
      durationMs,
    });
    return { ok: false, diagnostic: outcome.diagnostic };
  }

  private exchange(
    command: string,
    request: AnalyzerRequest,
  ): Promise<
    { ok: true; health: HealthResult } | { ok: false; diagnostic: Diagnostic; reason: string }
  > {
    const { logger, killTree } = this.options;
    return new Promise((resolve) => {
      let settled = false;
      let result: HealthResult | undefined;
      let lines = 0;
      let child: ChildProcessLike | undefined;
      const timeout: { timer?: ReturnType<typeof setTimeout> } = {};

      const finish = (
        outcome:
          | { ok: true; health: HealthResult }
          | { ok: false; diagnostic: Diagnostic; reason: string },
      ): void => {
        if (settled) return;
        settled = true;
        if (timeout.timer !== undefined) clearTimeout(timeout.timer);
        resolve(outcome);
      };
      const fail = (code: AnalyzerDiagnosticCode, reason: string, detail?: string): void => {
        finish({ ok: false, diagnostic: analyzerDiagnostic(code, detail), reason });
      };
      const abort = (code: AnalyzerDiagnosticCode, reason: string): void => {
        if (settled) return;
        if (child?.pid !== undefined) killTree(child.pid);
        fail(code, reason);
      };

      const onResponseLine = (text: string): void => {
        lines += 1;
        if (lines > 1) {
          abort('analyzer.malformed_output', 'extra_output');
          return;
        }
        let response: unknown;
        try {
          response = JSON.parse(text);
        } catch {
          abort('analyzer.malformed_output', 'not_json');
          return;
        }
        const version = (response as { protocolVersion?: unknown } | null)?.protocolVersion;
        if (
          typeof version === 'string' &&
          protocolMajor(version) !== protocolMajor(PROTOCOL_VERSION)
        ) {
          abort('analyzer.protocol_mismatch', 'major_version');
          return;
        }
        if (!validateAnalyzerResponse(response)) {
          abort('analyzer.malformed_output', 'schema');
          return;
        }
        if (response.id !== request.id) {
          abort('analyzer.malformed_output', 'id_mismatch');
          return;
        }
        if (response.error) {
          // The host only sends requests it believes valid, so any analyzer error means the two
          // sides disagree about the protocol.
          abort('analyzer.protocol_mismatch', `analyzer_error:${response.error.code}`);
          return;
        }
        if (!response.result || !('analyzerVersion' in response.result)) {
          abort('analyzer.malformed_output', 'wrong_result');
          return;
        }
        result = response.result;
      };

      const stdout = new NdjsonDecoder();
      const stderr = new NdjsonDecoder();
      const handleStdout = (events: ReturnType<NdjsonDecoder['push']>): void => {
        for (const event of events) {
          if (event.kind === 'overflow') abort(event.code, 'line_too_long');
          else onResponseLine(event.text);
        }
      };
      const handleStderr = (events: ReturnType<NdjsonDecoder['push']>): void => {
        for (const event of events) {
          if (event.kind === 'overflow') logger.warn('analyzer.stderr_overflow');
          else logger.analyzerStderr(event.text);
        }
      };

      try {
        child = this.options.spawn(command, [this.options.analyzerPath], {
          cwd: this.options.cwd,
          env: this.options.environment(),
        });
      } catch (error) {
        fail('analyzer.start_failed', 'spawn_threw', errorCode(error));
        return;
      }

      timeout.timer = setTimeout(() => {
        abort('analyzer.timeout', 'timeout');
      }, this.options.timeoutMs ?? ANALYZER_TIMEOUT_MS);

      child.onStdout((chunk) => {
        handleStdout(stdout.push(chunk));
      });
      child.onStderr((chunk) => {
        handleStderr(stderr.push(chunk));
      });
      child.onError((error) => {
        fail('analyzer.start_failed', 'spawn_error', error.code ?? 'unknown');
      });
      child.onClose((exitCode) => {
        handleStdout(stdout.end());
        handleStderr(stderr.end());
        if (exitCode !== 0) {
          fail(
            'analyzer.exit_nonzero',
            'exit',
            exitCode === null ? 'terminated by a signal' : `exit code ${String(exitCode)}`,
          );
        } else if (result) {
          finish({ ok: true, health: result });
        } else {
          fail('analyzer.exit_nonzero', 'no_response', 'exited without a response');
        }
      });

      child.write(`${JSON.stringify(request)}\n`);
      child.endInput();
    });
  }
}

function errorCode(error: unknown): string {
  const code = (error as { code?: unknown } | null)?.code;
  return typeof code === 'string' && /^[A-Z0-9_]{1,32}$/.test(code) ? code : 'unknown';
}
