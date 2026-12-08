import { describeRejected, type Redactor } from './redactor.ts';

/** The subset of `vscode.LogOutputChannel` the logger writes to (kept vscode-free for unit tests). */
export interface LogSink {
  trace(message: string): void;
  debug(message: string): void;
  info(message: string): void;
  warn(message: string): void;
  error(message: string): void;
}

export type LogLevel = keyof LogSink;
export type LogFields = Readonly<Record<string, unknown>>;

const ANALYZER_TEXT_LIMIT = 512;

/**
 * Structured, metadata-only logging (FR-025, research R14): each entry is `event {json fields}`, and
 * every field passes through the redactor. Callers log types, ids, durations and outcomes, never payloads.
 */
export class Logger {
  private readonly sink: LogSink;
  private readonly redactor: Redactor;

  constructor(sink: LogSink, redactor: Redactor) {
    this.sink = sink;
    this.redactor = redactor;
  }

  log(level: LogLevel, event: string, fields: LogFields = {}): void {
    this.sink[level](`${event} ${JSON.stringify(this.redactor.fields(fields))}`);
  }

  debug(event: string, fields?: LogFields): void {
    this.log('debug', event, fields);
  }

  info(event: string, fields?: LogFields): void {
    this.log('info', event, fields);
  }

  warn(event: string, fields?: LogFields): void {
    this.log('warn', event, fields);
  }

  error(event: string, fields?: LogFields): void {
    this.log('error', event, fields);
  }

  /** A rejected message: its sanitised type and a reason code, nothing else. */
  rejected(event: string, type: unknown, reason: string): void {
    this.sink.warn(`${event} ${JSON.stringify(describeRejected(type, reason))}`);
  }

  /** Forwards one analyzer stderr line: JSON log records are redacted; other text is truncated and redacted. */
  analyzerStderr(line: string): void {
    let record: unknown;
    try {
      record = JSON.parse(line);
    } catch {
      record = undefined;
    }
    if (typeof record === 'object' && record !== null && !Array.isArray(record)) {
      const { level, event, fields } = record as Record<string, unknown>;
      this.log(toLevel(level), 'analyzer.stderr', {
        event: typeof event === 'string' ? event : '<missing>',
        fields: typeof fields === 'object' && fields !== null ? fields : {},
      });
      return;
    }
    this.log('info', 'analyzer.stderr_text', { text: line.slice(0, ANALYZER_TEXT_LIMIT) });
  }
}

function toLevel(level: unknown): LogLevel {
  return level === 'error' || level === 'warn' || level === 'debug' || level === 'trace'
    ? level
    : 'info';
}
