/** Newline-delimited JSON framing for analyzer output (research R3). */

/** The longest accepted line, in UTF-8 bytes, excluding the terminator. */
export const MAX_LINE_BYTES = 1024 * 1024;

export type NdjsonEvent =
  { kind: 'line'; text: string } | { kind: 'overflow'; code: 'analyzer.malformed_output' };

/**
 * Splits a byte stream into lines. A trailing `\r` is dropped, blank lines are skipped, and a line
 * longer than the limit is reported once as an overflow and discarded up to its terminator.
 */
export class NdjsonDecoder {
  private readonly maxLineBytes: number;
  private chunks: Uint8Array[] = [];
  private buffered = 0;
  private overflowing = false;

  constructor(maxLineBytes: number = MAX_LINE_BYTES) {
    this.maxLineBytes = maxLineBytes;
  }

  push(chunk: Uint8Array): NdjsonEvent[] {
    const events: NdjsonEvent[] = [];
    let rest = chunk;
    while (rest.length > 0) {
      const newline = rest.indexOf(0x0a);
      const part = newline < 0 ? rest : rest.subarray(0, newline);
      this.append(part, events);
      if (newline < 0) break;
      this.completeLine(events);
      rest = rest.subarray(newline + 1);
    }
    return events;
  }

  end(): NdjsonEvent[] {
    const events: NdjsonEvent[] = [];
    if (this.buffered > 0 || this.overflowing) this.completeLine(events);
    return events;
  }

  private append(part: Uint8Array, events: NdjsonEvent[]): void {
    if (this.overflowing || part.length === 0) return;
    // One byte of slack so a line of exactly the limit followed by `\r` is still accepted.
    if (this.buffered + part.length > this.maxLineBytes + 1) {
      this.overflowing = true;
      this.chunks = [];
      this.buffered = 0;
      events.push({ kind: 'overflow', code: 'analyzer.malformed_output' });
      return;
    }
    this.chunks.push(part.slice());
    this.buffered += part.length;
  }

  private completeLine(events: NdjsonEvent[]): void {
    const wasOverflowing = this.overflowing;
    let bytes = Buffer.concat(this.chunks, this.buffered);
    this.chunks = [];
    this.buffered = 0;
    this.overflowing = false;
    if (wasOverflowing) return;
    if (bytes.length > 0 && bytes[bytes.length - 1] === 0x0d) bytes = bytes.subarray(0, -1);
    if (bytes.length > this.maxLineBytes) {
      events.push({ kind: 'overflow', code: 'analyzer.malformed_output' });
      return;
    }
    const text = bytes.toString('utf8');
    if (text.trim() !== '') events.push({ kind: 'line', text });
  }
}
