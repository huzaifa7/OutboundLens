import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { searchLogs } from '../../scripts/lib/diagnostic-output.ts';
import { CANARY_VALUE } from '../editor-support/canary.ts';

/** The editor's log folder holds no planted secret (spec SC-006). */

let logs = '';
afterEach(() => {
  if (logs) rmSync(logs, { recursive: true, force: true });
  logs = '';
});

function folder(files: Record<string, string | Buffer>): string {
  logs = mkdtempSync(path.join(tmpdir(), 'outboundlens-logs-'));
  for (const [name, content] of Object.entries(files)) {
    mkdirSync(path.dirname(path.join(logs, name)), { recursive: true });
    writeFileSync(path.join(logs, name), content);
  }
  return logs;
}

describe('searching the log folder', () => {
  it('names the file that holds a piece of the planted secret, however deep', () => {
    const at = folder({
      'a/main.log': 'started',
      'a/window1/exthost/OutboundLens.log': `value=${CANARY_VALUE.slice(0, 20)}`,
    });
    expect(searchLogs(at).found).toEqual(['a/window1/exthost/OutboundLens.log']);
  });

  it('finds it written as UTF-16', () => {
    const at = folder({ 'b.log': Buffer.from(CANARY_VALUE, 'utf16le') });
    expect(searchLogs(at).found).toEqual(['b.log']);
  });

  it('gives the text it read, so that the caller can tell the product wrote to it', () => {
    const result = searchLogs(folder({ 'a.log': 'extension.activated' }));
    expect(result).toMatchObject({ found: [], files: 1 });
    expect(result.text).toContain('extension.activated');
  });

  it('fails on a folder that cannot be read or holds no file', () => {
    expect(() => searchLogs(path.join(folder({}), 'none'))).toThrow();
    expect(() => searchLogs(logs)).toThrow('no file');
  });
});
