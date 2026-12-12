import { describe, expect, it } from 'vitest';
import { CANARY_VALUE, findSecretPiece, piecesOf } from '../editor-support/canary.ts';
import { CANARY as CORPUS_CANARY } from './hostile-corpus.ts';
import { Collector, type Source } from './collect.ts';
import { readFileSync } from 'node:fs';

const SOURCES: Source[] = [
  'message-to-panel',
  'message-to-host',
  'log',
  'status',
  'notice',
  'diagnostic',
  'remembered-view',
  'error',
  'written-to-disk',
];

describe('canary search', () => {
  it('uses the same canary as the editor harness', () => {
    const harness = readFileSync('tests/editor-support/harness.ts', 'utf8');
    expect(harness).toContain(CANARY_VALUE);
    expect(CORPUS_CANARY).toBe(CANARY_VALUE);
  });

  it('finds the whole canary, half of it, and a run of eight characters', () => {
    expect(findSecretPiece(`x ${CANARY_VALUE} y`)).toBeDefined();
    expect(findSecretPiece(`x ${CANARY_VALUE.slice(0, 16)}`)).toBeDefined();
    expect(findSecretPiece(`x ${CANARY_VALUE.slice(10, 18)}`)).toBeDefined();
  });

  it('does not find seven characters or unrelated text', () => {
    expect(findSecretPiece(`x ${CANARY_VALUE.slice(0, 7)} y`)).toBeUndefined();
    expect(findSecretPiece('nothing to see')).toBeUndefined();
  });

  it('lists the pieces, longest first', () => {
    const pieces = piecesOf('abcdefghij', 8);
    expect(pieces[0]).toBe('abcdefghij');
    expect(pieces).toContain('cdefghij');
    expect(pieces.every((piece) => piece.length >= 8)).toBe(true);
  });
});

describe('Collector', () => {
  it.each(SOURCES)('finds a canary planted in %s', (source) => {
    const collector = new Collector();
    collector.record(source, { note: `value ${CANARY_VALUE.slice(5, 20)}` });
    collector.record('log', 'a harmless line');
    expect(collector.leaks().map((item) => item.source)).toEqual([source]);
  });

  it('finds a canary written to the log sink at every level', () => {
    const collector = new Collector();
    const sink = collector.logSink();
    sink.trace('t');
    sink.debug('d');
    sink.info('i');
    sink.warn('w');
    sink.error(`e ${CANARY_VALUE}`);
    expect(collector.count('log')).toBe(5);
    expect(collector.leaks()).toHaveLength(1);
  });

  it('reports no leak when nothing holds one', () => {
    const collector = new Collector();
    for (const source of SOURCES) collector.record(source, 'clean');
    expect(collector.leaks()).toEqual([]);
  });
});
