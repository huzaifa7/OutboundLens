import { randomUUID } from 'node:crypto';
import {
  PROTOCOL_VERSION,
  protocolMajor,
  validateAnalyzerNotification,
  validateAnalyzerResponse,
  type AnalyzerRequest,
  type AnalyzerResponse,
  type Diagnostic,
  type HealthResult,
  type ScanBatch,
  type ScanProgress,
  type ScanSummary,
} from '@outboundlens/contracts';
import type { Logger } from '../logging/logger.ts';
import { AttributionReferences } from './attribution-references.ts';
import type { ChildProcessLike, SpawnProcess } from './child-process.ts';
import { analyzerDiagnostic, type AnalyzerDiagnosticCode } from './diagnostics.ts';
import { NdjsonDecoder } from './ndjson.ts';
import type { RuntimeLocation } from './runtime-locator.ts';

/** The analyzer is killed (with its process tree) if it has not finished within this time (FR-026). */
export const ANALYZER_TIMEOUT_MS = 15_000;

/** The longest a scan may take in total (research R2). */
export const SCAN_TIMEOUT_MS = 10 * 60_000;

/** A scan that sends nothing for this long is stopped (research R2). */
export const SCAN_IDLE_TIMEOUT_MS = 30_000;

export type HealthOutcome =
  { ok: true; health: HealthResult; durationMs: number } | { ok: false; diagnostic: Diagnostic };

/** Receives a scan's output as it arrives, already validated. */
export interface ScanHandlers {
  progress(progress: ScanProgress): void;
  batch(batch: ScanBatch): void;
}

export type ScanOutcome =
  | { kind: 'completed'; summary: ScanSummary }
  | { kind: 'cancelled' }
  | { kind: 'failed'; diagnostic: Diagnostic };

/** Why the analyzer's output is unacceptable. `reason` is a fixed code, safe to log. */
interface Rejection {
  code: AnalyzerDiagnosticCode;
  reason: string;
}

/** One request's side of the protocol. */
interface Conversation {
  /** Handles one parsed output line; returns a rejection to kill the analyzer. */
  receive(message: unknown): Rejection | undefined;
  /** Whether the final response has arrived. */
  isComplete(): boolean;
}

type ExchangeResult = { ok: true } | { ok: false; diagnostic: Diagnostic; reason: string };

/** When to give up on the analyzer. */
interface Limits {
  timeoutMs: number;
  /** Also give up after this long without output. */
  idleTimeoutMs?: number;
  /** The user cancelling. */
  signal?: AbortSignal | undefined;
}

const CANCELLED = 'cancelled';

const malformed = (reason: string): Rejection => ({ code: 'analyzer.malformed_output', reason });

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
  private lastPid: number | undefined;

  constructor(options: AnalyzerClientOptions) {
    this.options = options;
  }

  /**
   * The id of the most recent analyzer process. For the test harness only: it is how a test checks
   * that a cancelled scan left no process behind. Never logged or sent to the Webview.
   */
  lastProcessId(): number | undefined {
    return this.lastPid;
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
    let result: HealthResult | undefined;
    const exchange = await this.exchange(
      runtime.command,
      { protocolVersion: PROTOCOL_VERSION, id, method: 'health', params: {} },
      {
        receive: (message) => {
          if (result) return malformed('extra_output');
          const checked = checkResponse(message, id);
          if ('rejection' in checked) return checked.rejection;
          const { response } = checked;
          if (response.error) {
            // The host only sends requests it believes valid, so any analyzer error means the two
            // sides disagree about the protocol.
            return {
              code: 'analyzer.protocol_mismatch',
              reason: `analyzer_error:${response.error.code}`,
            };
          }
          if (!response.result || !('analyzerVersion' in response.result)) {
            return malformed('wrong_result');
          }
          result = response.result;
          return undefined;
        },
        isComplete: () => result !== undefined,
      },
      { timeoutMs: this.options.timeoutMs ?? ANALYZER_TIMEOUT_MS },
    );
    const durationMs = Math.round(now() - started);
    if (exchange.ok && result) {
      logger.info('analyzer.health', {
        requestId: id,
        outcome: 'ok',
        durationMs,
        // The locator picks the highest .NET 10+ runtime installed, but roll-forward runs the
        // analyzer on the lowest compatible one, which the analyzer reports itself.
        highestRuntimeFound: runtime.version,
        analyzerRuntime: result.runtimeVersion,
      });
      return { ok: true, health: result, durationMs };
    }
    const failure = exchange.ok ? noResponse() : exchange;
    logger.warn('analyzer.health_failed', {
      requestId: id,
      code: failure.diagnostic.code,
      reason: failure.reason,
      durationMs,
    });
    return { ok: false, diagnostic: failure.diagnostic };
  }

  /**
   * Scans the folders' configuration and source code (analyzer-workspace-scan-protocol.md). Paths go to the
   * analyzer and nowhere else; the log gets counts, durations and outcomes only. Aborting the
   * signal kills the analyzer, which writes nothing, so that is safe at any moment.
   */
  async scan(
    folderPaths: string[],
    handlers: ScanHandlers,
    signal?: AbortSignal,
  ): Promise<ScanOutcome> {
    const { logger } = this.options;
    const now = this.options.now ?? (() => performance.now());
    const started = now();
    const runtime = await this.options.locateRuntime();
    if (!runtime.ok) {
      logger.warn('analyzer.scan_failed', { code: runtime.diagnostic.code, reason: 'runtime' });
      return { kind: 'failed', diagnostic: runtime.diagnostic };
    }
    if (signal?.aborted) return { kind: 'cancelled' };

    const id = (this.options.newId ?? randomUUID)();
    let summary: ScanSummary | undefined;
    let findings = 0;
    let diagnostics = 0;
    const references = new AttributionReferences();
    const exchange = await this.exchange(
      runtime.command,
      {
        protocolVersion: PROTOCOL_VERSION,
        id,
        method: 'scanWorkspace',
        params: {
          workspaceFolders: folderPaths.map((path) => ({ path })) as [
            { path: string },
            ...{ path: string }[],
          ],
        },
      },
      {
        receive: (message) => {
          if (summary) return malformed('extra_output');
          if (isNotificationShape(message)) {
            if (!validateAnalyzerNotification(message)) return malformed('schema');
            if (message.id !== id) return malformed('id_mismatch');
            if (message.progress) handlers.progress(message.progress);
            if (message.batch) {
              if (!references.accept(message.batch)) return malformed('unknown_reference');
              findings +=
                message.batch.findings.length + (message.batch.sourceFindings?.length ?? 0);
              diagnostics += message.batch.diagnostics.length;
              handlers.batch(message.batch);
            }
            return undefined;
          }
          const checked = checkResponse(message, id);
          if ('rejection' in checked) return checked.rejection;
          const { response } = checked;
          if (response.error) {
            return {
              code:
                response.error.code === 'internal_error'
                  ? 'analyzer.exit_nonzero'
                  : 'analyzer.protocol_mismatch',
              reason: `analyzer_error:${response.error.code}`,
            };
          }
          if (!response.result || !('findingCount' in response.result)) {
            return malformed('wrong_result');
          }
          if (
            response.result.findingCount !== findings ||
            response.result.diagnosticCount !== diagnostics ||
            (response.result.applicationCount ?? 0) !== references.applicationCount
          ) {
            return malformed('count_mismatch');
          }
          summary = response.result;
          return undefined;
        },
        isComplete: () => summary !== undefined,
      },
      { timeoutMs: SCAN_TIMEOUT_MS, idleTimeoutMs: SCAN_IDLE_TIMEOUT_MS, signal },
    );
    const durationMs = Math.round(now() - started);
    if (exchange.ok && summary) {
      logger.info('analyzer.scan', {
        requestId: id,
        outcome: summary.state,
        findings,
        diagnostics,
        durationMs,
      });
      return { kind: 'completed', summary };
    }
    const failure = exchange.ok ? noResponse() : exchange;
    if (failure.reason === CANCELLED) {
      logger.info('analyzer.scan', {
        requestId: id,
        outcome: CANCELLED,
        findings,
        diagnostics,
        durationMs,
      });
      return { kind: 'cancelled' };
    }
    logger.warn('analyzer.scan_failed', {
      requestId: id,
      code: failure.diagnostic.code,
      reason: failure.reason,
      findings,
      diagnostics,
      durationMs,
    });
    return { kind: 'failed', diagnostic: failure.diagnostic };
  }

  /** Runs one analyzer process for one request, feeding its output lines to the conversation. */
  private exchange(
    command: string,
    request: AnalyzerRequest,
    conversation: Conversation,
    { timeoutMs, idleTimeoutMs, signal }: Limits,
  ): Promise<ExchangeResult> {
    const { logger, killTree } = this.options;
    return new Promise((resolve) => {
      let settled = false;
      let child: ChildProcessLike | undefined;
      const timers: {
        total?: ReturnType<typeof setTimeout>;
        idle?: ReturnType<typeof setTimeout>;
      } = {};

      const finish = (outcome: ExchangeResult): void => {
        if (settled) return;
        settled = true;
        clearTimeout(timers.total);
        clearTimeout(timers.idle);
        signal?.removeEventListener('abort', cancel);
        resolve(outcome);
      };
      const fail = (code: AnalyzerDiagnosticCode, reason: string, detail?: string): void => {
        finish({ ok: false, diagnostic: analyzerDiagnostic(code, detail), reason });
      };
      const kill = (): void => {
        if (child?.pid !== undefined) killTree(child.pid);
      };
      const abort = (code: AnalyzerDiagnosticCode, reason: string, message?: string): void => {
        if (settled) return;
        kill();
        const diagnostic = analyzerDiagnostic(code);
        finish({
          ok: false,
          diagnostic: message ? { ...diagnostic, message } : diagnostic,
          reason,
        });
      };
      const cancel = (): void => {
        abort('analyzer.exit_nonzero', CANCELLED);
      };
      const waitForOutput = (): void => {
        if (idleTimeoutMs === undefined || settled) return;
        clearTimeout(timers.idle);
        timers.idle = setTimeout(() => {
          abort(
            'analyzer.timeout',
            'idle_timeout',
            scanTimeoutMessage('sent nothing', idleTimeoutMs),
          );
        }, idleTimeoutMs);
      };

      const onLine = (text: string): void => {
        if (settled) return;
        let message: unknown;
        try {
          message = JSON.parse(text);
        } catch {
          abort(
            'analyzer.malformed_output',
            conversation.isComplete() ? 'extra_output' : 'not_json',
          );
          return;
        }
        const rejection = conversation.receive(message);
        if (rejection) abort(rejection.code, rejection.reason);
      };

      const stdout = new NdjsonDecoder();
      const stderr = new NdjsonDecoder();
      const handleStdout = (events: ReturnType<NdjsonDecoder['push']>): void => {
        for (const event of events) {
          if (event.kind === 'overflow') abort(event.code, 'line_too_long');
          else onLine(event.text);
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
        this.lastPid = child.pid;
      } catch (error) {
        fail('analyzer.start_failed', 'spawn_threw', errorCode(error));
        return;
      }

      timers.total = setTimeout(() => {
        abort(
          'analyzer.timeout',
          'timeout',
          idleTimeoutMs === undefined
            ? undefined
            : scanTimeoutMessage('had not finished', timeoutMs),
        );
      }, timeoutMs);
      waitForOutput();
      signal?.addEventListener('abort', cancel);

      child.onStdout((chunk) => {
        waitForOutput();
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
        } else if (conversation.isComplete()) {
          finish({ ok: true });
        } else {
          finish(noResponse());
        }
      });

      child.write(`${JSON.stringify(request)}\n`);
      child.endInput();
    });
  }
}

function scanTimeoutMessage(what: string, ms: number): string {
  const limit = ms < 60_000 ? `${String(ms / 1000)} seconds` : `${String(ms / 60_000)} minutes`;
  return `The scan was stopped because the OutboundLens analyzer ${what} after ${limit}. Results found before then are shown.`;
}

function noResponse(): { ok: false; diagnostic: Diagnostic; reason: string } {
  return {
    ok: false,
    diagnostic: analyzerDiagnostic('analyzer.exit_nonzero', 'exited without a response'),
    reason: 'no_response',
  };
}

/** A line with `progress` or `batch` is a notification; anything else must be the response. */
function isNotificationShape(message: unknown): boolean {
  return (
    typeof message === 'object' && message !== null && ('progress' in message || 'batch' in message)
  );
}

/** Checks the version, shape and id of a line that should be the final response. */
function checkResponse(
  message: unknown,
  id: string,
): { response: AnalyzerResponse } | { rejection: Rejection } {
  const version = (message as { protocolVersion?: unknown } | null)?.protocolVersion;
  if (typeof version === 'string' && protocolMajor(version) !== protocolMajor(PROTOCOL_VERSION)) {
    return { rejection: { code: 'analyzer.protocol_mismatch', reason: 'major_version' } };
  }
  if (!validateAnalyzerResponse(message)) return { rejection: malformed('schema') };
  if (message.id !== id) return { rejection: malformed('id_mismatch') };
  return { response: message };
}

function errorCode(error: unknown): string {
  const code = (error as { code?: unknown } | null)?.code;
  return typeof code === 'string' && /^[A-Z0-9_]{1,32}$/.test(code) ? code : 'unknown';
}
