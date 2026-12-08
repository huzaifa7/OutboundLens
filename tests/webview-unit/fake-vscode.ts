import type { VsCodeApi } from '../../src/webview/src/bridge.ts';

/** Stands in for acquireVsCodeApi(): records what the Webview posts and delivers host messages. */
export class FakeVsCode implements VsCodeApi {
  readonly posted: unknown[] = [];

  postMessage(message: unknown): void {
    this.posted.push(message);
  }

  /** Delivers `data` the way VS Code does: a MessageEvent on window. */
  deliver(data: unknown): void {
    window.dispatchEvent(new MessageEvent('message', { data }));
  }

  ofType(type: string): Record<string, unknown>[] {
    return this.posted.filter(
      (m): m is Record<string, unknown> => (m as { type?: unknown } | null)?.type === type,
    );
  }
}
