import type { ChildProcessLike } from '../../../src/extension/src/analyzer/child-process.ts';

type Listener<T> = (value: T) => void;

/**
 * A scripted analyzer process. `onRequest` runs when the host closes stdin and receives the request
 * lines written; it drives the child through `stdout`, `stderr`, `fail` and `close`.
 */
export class FakeChild implements ChildProcessLike {
  readonly pid: number | undefined = 4242;
  readonly written: string[] = [];
  inputEnded = false;
  private readonly stdoutListeners: Listener<Uint8Array>[] = [];
  private readonly stderrListeners: Listener<Uint8Array>[] = [];
  private readonly errorListeners: Listener<{ code?: string | undefined }>[] = [];
  private readonly closeListeners: Listener<number | null>[] = [];
  private readonly onRequest: (child: FakeChild, requestLines: string[]) => void;

  constructor(onRequest: (child: FakeChild, requestLines: string[]) => void) {
    this.onRequest = onRequest;
  }

  write(data: string): void {
    this.written.push(data);
  }

  endInput(): void {
    this.inputEnded = true;
    this.onRequest(this, this.written.join('').split('\n').filter(Boolean));
  }

  onStdout(listener: Listener<Uint8Array>): void {
    this.stdoutListeners.push(listener);
  }

  onStderr(listener: Listener<Uint8Array>): void {
    this.stderrListeners.push(listener);
  }

  onError(listener: Listener<{ code?: string | undefined }>): void {
    this.errorListeners.push(listener);
  }

  onClose(listener: Listener<number | null>): void {
    this.closeListeners.push(listener);
  }

  stdout(text: string): this {
    const chunk = new TextEncoder().encode(text);
    for (const l of this.stdoutListeners) l(chunk);
    return this;
  }

  stderr(text: string): this {
    const chunk = new TextEncoder().encode(text);
    for (const l of this.stderrListeners) l(chunk);
    return this;
  }

  fail(code: string): this {
    for (const l of this.errorListeners) l({ code });
    return this;
  }

  close(exitCode: number | null): this {
    for (const l of this.closeListeners) l(exitCode);
    return this;
  }
}
