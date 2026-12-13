import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
  checkMedia,
  folderHash,
  MAX_PICTURE_BYTES,
  MAX_TOTAL_BYTES,
  mediaRecord,
  type MediaRecord,
} from '../../scripts/lib/media.ts';

/** The pictures match the product and stay small (Feature 10, spec FR-022). */

const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
let root = '';
afterEach(() => {
  if (root) rmSync(root, { recursive: true, force: true });
  root = '';
});

const put = (file: string, content: string | Buffer): void => {
  const at = path.join(root, file);
  mkdirSync(path.dirname(at), { recursive: true });
  writeFileSync(at, content);
};

/** A repository with a sample, a built panel, two pictures and a record that matches them. */
function repository(): MediaRecord {
  root = mkdtempSync(path.join(tmpdir(), 'outboundlens-media-'));
  put('samples/shop-demo/src/A.cs', 'class A {}\n');
  put('src/extension/dist/webview/main.js', 'script');
  put('src/extension/dist/webview/main.css', 'style');
  put('docs/media/one.png', PNG);
  put('docs/media/two.png', PNG);
  const record = mediaRecord(root, ['one.png', 'two.png']);
  put('docs/media/media.json', JSON.stringify(record));
  return record;
}

describe('the pictures record', () => {
  it('passes for the files it was made from', () => {
    repository();
    expect(checkMedia(root)).toEqual([]);
  });

  it.each(['main.js', 'main.css'])('fails when the built %s changed', (file) => {
    repository();
    put(`src/extension/dist/webview/${file}`, 'changed');
    expect(checkMedia(root).join(' ')).toContain(file);
  });

  it('fails when the sample changed', () => {
    repository();
    put('samples/shop-demo/src/B.cs', 'class B {}\n');
    expect(checkMedia(root).join(' ')).toContain('sample');
  });

  it('does not see a difference of line endings in the sample', () => {
    repository();
    const before = folderHash(path.join(root, 'samples/shop-demo'));
    put('samples/shop-demo/src/A.cs', 'class A {}\r\n');
    expect(folderHash(path.join(root, 'samples/shop-demo'))).toBe(before);
  });

  it('accepts a changed panel that a named person says does not affect the pictures', () => {
    const record = repository();
    put('src/extension/dist/webview/main.js', 'changed');
    const now = mediaRecord(root, record.pictures).panel;
    const unaffectedSince = { ...now, reason: 'a message only', name: 'A Person' };
    put('docs/media/media.json', JSON.stringify({ ...record, unaffectedSince }));
    expect(checkMedia(root)).toEqual([]);

    // The statement covers the build it was made about, not the next one.
    put('src/extension/dist/webview/main.js', 'changed again');
    expect(checkMedia(root)).not.toEqual([]);
  });

  it.each(['reason', 'name'])('rejects such a statement without a %s', (field) => {
    const record = repository();
    put('src/extension/dist/webview/main.js', 'changed');
    const unaffectedSince = {
      ...mediaRecord(root, record.pictures).panel,
      reason: 'a message only',
      name: 'A Person',
      [field]: ' ',
    };
    put('docs/media/media.json', JSON.stringify({ ...record, unaffectedSince }));
    expect(checkMedia(root)).not.toEqual([]);
  });

  it('fails on a missing picture, one that is not a PNG, and one that is too large', () => {
    repository();
    rmSync(path.join(root, 'docs/media/one.png'));
    put('docs/media/two.png', 'GIF89a');
    expect(checkMedia(root)).toEqual([
      expect.stringContaining('one.png'),
      expect.stringContaining('two.png'),
    ]);
    put('docs/media/one.png', PNG);
    put('docs/media/two.png', Buffer.concat([PNG, Buffer.alloc(MAX_PICTURE_BYTES)]));
    expect(checkMedia(root).join(' ')).toContain('two.png');
  });

  it('fails when the pictures together are too large', () => {
    repository();
    const names = Array.from({ length: 6 }, (_, i) => `${String(i)}.png`);
    const each = Buffer.concat([PNG, Buffer.alloc(Math.floor(MAX_TOTAL_BYTES / 6))]);
    for (const name of names) put(`docs/media/${name}`, each);
    put('docs/media/media.json', JSON.stringify(mediaRecord(root, names)));
    expect(checkMedia(root).join(' ')).toContain('together');
  });
});

describe('the committed pictures', () => {
  const repo = path.resolve(import.meta.dirname, '../..');
  const record = JSON.parse(
    readFileSync(path.join(repo, 'docs/media/media.json'), 'utf8'),
  ) as MediaRecord;

  it('are the four the plan names, made from the current sample', () => {
    expect([...record.pictures].sort()).toEqual([
      'graph-dark.png',
      'graph-light.png',
      'inspector-dark.png',
      'list-dark.png',
    ]);
    expect(record.sample).toBe(folderHash(path.join(repo, 'samples/shop-demo')));
  });

  it('are PNG files within the size limits', () => {
    let total = 0;
    for (const name of record.pictures) {
      const picture = readFileSync(path.join(repo, 'docs/media', name));
      expect(picture.subarray(0, 8), name).toEqual(PNG);
      expect(picture.length, name).toBeLessThanOrEqual(MAX_PICTURE_BYTES);
      total += picture.length;
    }
    expect(total).toBeLessThanOrEqual(MAX_TOTAL_BYTES);
  });
});
