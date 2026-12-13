import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { describeZip, readZipEntry, sha256, zipDirectory } from '../../scripts/lib/zip-entries.ts';
import { buildZip } from './lib/zip.ts';

const hash = (text: string): string => createHash('sha256').update(text).digest('hex');
const ENTRIES = { 'extension/a.txt': 'alpha '.repeat(50), 'extension/b.txt': '' };

describe.each([
  ['stored', false],
  ['deflated', true],
])('a zip with %s entries', (_, deflate) => {
  const zip = buildZip(ENTRIES, { deflate, dosTime: 0x5b8c0000 });

  it('describes each entry by name, size, checksum and date', () => {
    expect(describeZip(zip)).toEqual(
      Object.entries(ENTRIES).map(([name, content]) => ({
        name,
        size: content.length,
        crc: expect.any(Number) as number,
        time: 0x5b8c0000,
        sha256: hash(content),
      })),
    );
  });

  it('reads one entry back', () => {
    expect(readZipEntry(zip, 'extension/a.txt').toString()).toBe(ENTRIES['extension/a.txt']);
  });
});

describe('what is refused', () => {
  it('says so when the entry is not there', () => {
    expect(() => readZipEntry(buildZip(ENTRIES), 'extension/c.txt')).toThrow(/extension\/c\.txt/);
  });

  it('rejects data that is not a zip', () => {
    expect(() => zipDirectory(Buffer.from('not a zip'))).toThrow(/zip/i);
  });

  it('rejects an entry whose content does not match its checksum', () => {
    const zip = buildZip({ 'a.txt': 'abc' });
    zip.write('x', zip.indexOf('abc'));
    expect(() => readZipEntry(zip, 'a.txt')).toThrow(/corrupt/i);
  });
});

describe('sha256', () => {
  it('is the hexadecimal digest of the bytes', () => {
    expect(sha256(Buffer.from('abc'))).toBe(hash('abc'));
  });
});
