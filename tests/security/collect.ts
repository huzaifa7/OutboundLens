import type { LogSink } from '../../src/extension/src/logging/logger.ts';
import { CANARY_VALUE, findSecretPiece } from '../editor-support/canary.ts';

/** Where a piece of collected text came from (research R5). */
export type Source =
  | 'message-to-panel'
  | 'message-to-host'
  | 'log'
  | 'status'
  | 'notice'
  | 'diagnostic'
  | 'remembered-view'
  | 'error'
  | 'written-to-disk';

export interface Collected {
  readonly source: Source;
  readonly text: string;
}

/**
 * Gathers everything a run produces (messages both ways, log lines, status, notice and diagnostic
 * text, the remembered view, error text, anything written) so one search covers all of it.
 */
export class Collector {
  private readonly items: Collected[] = [];

  record(source: Source, value: unknown): void {
    const text = typeof value === 'string' ? value : JSON.stringify(value);
    this.items.push({ source, text });
  }

  /** A log sink that records every line, at every level. */
  logSink(): LogSink {
    const push = (line: string): void => {
      this.record('log', line);
    };
    return { trace: push, debug: push, info: push, warn: push, error: push };
  }

  get all(): readonly Collected[] {
    return this.items;
  }

  count(source: Source): number {
    return this.items.filter((item) => item.source === source).length;
  }

  /** Everything collected, joined (for a plain `includes` check). */
  text(): string {
    return this.items.map((item) => item.text).join('\n');
  }

  /** Items holding the secret, whole or in part. */
  leaks(secret: string = CANARY_VALUE): Collected[] {
    return this.items.filter((item) => findSecretPiece(item.text, secret) !== undefined);
  }
}
