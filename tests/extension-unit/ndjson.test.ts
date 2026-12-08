import { describe, expect, it } from 'vitest';
import { MAX_LINE_BYTES, NdjsonDecoder } from '../../src/extension/src/analyzer/ndjson.ts';

const bytes = (text: string): Uint8Array => new TextEncoder().encode(text);

describe('NdjsonDecoder', () => {
  it('joins a message split across chunks', () => {
    const decoder = new NdjsonDecoder();
    expect(decoder.push(bytes('{"a":'))).toEqual([]);
    expect(decoder.push(bytes('1}\n'))).toEqual([{ kind: 'line', text: '{"a":1}' }]);
  });

  it('returns several messages from one chunk', () => {
    expect(new NdjsonDecoder().push(bytes('{"a":1}\n{"b":2}\n{"c"'))).toEqual([
      { kind: 'line', text: '{"a":1}' },
      { kind: 'line', text: '{"b":2}' },
    ]);
  });

  it('tolerates CRLF line endings and skips blank lines', () => {
    expect(new NdjsonDecoder().push(bytes('{"a":1}\r\n\r\n'))).toEqual([
      { kind: 'line', text: '{"a":1}' },
    ]);
  });

  it('decodes a multi-byte character split across chunks', () => {
    const encoded = bytes('{"é":1}\n');
    const decoder = new NdjsonDecoder();
    expect(decoder.push(encoded.slice(0, 3))).toEqual([]);
    expect(decoder.push(encoded.slice(3))).toEqual([{ kind: 'line', text: '{"é":1}' }]);
  });

  it('returns a trailing unterminated line at end of stream', () => {
    const decoder = new NdjsonDecoder();
    decoder.push(bytes('{"a":1}'));
    expect(decoder.end()).toEqual([{ kind: 'line', text: '{"a":1}' }]);
  });

  it('reports a line over 1 MiB once as analyzer.malformed_output and recovers', () => {
    const decoder = new NdjsonDecoder();
    const big = 'x'.repeat(MAX_LINE_BYTES);
    expect(decoder.push(bytes(big))).toEqual([]);
    expect(decoder.push(bytes('yy'))).toEqual([
      { kind: 'overflow', code: 'analyzer.malformed_output' },
    ]);
    expect(decoder.push(bytes('zz\n{"ok":1}\n'))).toEqual([{ kind: 'line', text: '{"ok":1}' }]);
  });

  it('accepts a line of exactly 1 MiB', () => {
    const decoder = new NdjsonDecoder();
    const events = decoder.push(bytes(`${'x'.repeat(MAX_LINE_BYTES)}\n`));
    expect(events).toHaveLength(1);
    expect(events[0]?.kind).toBe('line');
  });
});
