import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { describe, expect, it } from 'vitest';
import { AUDIT_RECORDS, NO_UNTRUSTED_TEXT, type SinkRecord } from './audit-records.ts';

const PANEL = join('src', 'webview', 'src');
const SCHEMA = join('src', 'contracts', 'schemas', 'webview-message.schema.json');

/** Titles of the messages in the schema: the entries whose `type` is one fixed value. */
function messageTitles(): string[] {
  const titles: string[] = [];
  const walk = (node: unknown): void => {
    if (Array.isArray(node)) {
      node.forEach(walk);
    } else if (typeof node === 'object' && node !== null) {
      const object = node as Record<string, unknown>;
      const properties = object['properties'] as Record<string, { const?: unknown }> | undefined;
      if (typeof object['title'] === 'string' && typeof properties?.['type']?.const === 'string') {
        titles.push(object['title']);
      }
      Object.values(object).forEach(walk);
    }
  };
  walk(JSON.parse(readFileSync(SCHEMA, 'utf8')) as unknown);
  return titles;
}

function panelFiles(directory: string = PANEL): string[] {
  return readdirSync(directory).flatMap((name) => {
    const path = join(directory, name);
    if (statSync(path).isDirectory()) return panelFiles(path);
    return /\.(ts|tsx)$/.test(name) ? [relative(PANEL, path).replace(/\\/g, '/')] : [];
  });
}

describe('the audit inventory (FR-025)', () => {
  it('reads twelve messages from the schema', () => {
    expect(messageTitles()).toHaveLength(12);
  });

  it('has one record for every message in the schema, and none for a message that is not there', () => {
    const titles = messageTitles().sort();
    const recorded = AUDIT_RECORDS.flatMap((record) =>
      record.kind === 'message' ? [record.title] : [],
    ).sort();
    expect(recorded).toEqual(titles);
  });

  it('gives each record a source, a control and at least one test', () => {
    for (const record of AUDIT_RECORDS) {
      expect(record.source.length, record.id).toBeGreaterThan(0);
      expect(record.madeSafeBy.length, record.id).toBeGreaterThan(0);
      expect(record.provedBy.length, `${record.id} has no test`).toBeGreaterThan(0);
    }
  });

  it('has unique ids', () => {
    const ids = AUDIT_RECORDS.map((record) => record.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('names only tests that exist', () => {
    for (const record of AUDIT_RECORDS) {
      for (const proof of record.provedBy) {
        expect(existsSync(proof.file), `${record.id}: ${proof.file} is missing`).toBe(true);
        expect(
          readFileSync(proof.file, 'utf8').includes(proof.test),
          `${record.id}: "${proof.test}" is not in ${proof.file}`,
        ).toBe(true);
      }
    }
  });

  it('covers every file of the panel, or says why it shows no repository text', () => {
    const claimed = new Set(
      AUDIT_RECORDS.filter((record): record is SinkRecord => record.kind === 'text-sink').flatMap(
        (record) => [...record.files],
      ),
    );
    const files = panelFiles();
    const missing = files.filter((file) => !claimed.has(file) && !(file in NO_UNTRUSTED_TEXT));
    expect(missing, `panel files with no audit record: ${missing.join(', ')}`).toEqual([]);

    const gone = [...claimed, ...Object.keys(NO_UNTRUSTED_TEXT)].filter(
      (file) => !files.includes(file),
    );
    expect(gone, `audit names files that are not there: ${gone.join(', ')}`).toEqual([]);

    const both = Object.keys(NO_UNTRUSTED_TEXT).filter((file) => claimed.has(file));
    expect(both).toEqual([]);
  });
});

/** Ways to run script or write markup (research R1). Lint stops them too; this does not depend on lint. */
const SINKS: readonly [string, RegExp][] = [
  ['dangerouslySetInnerHTML', /dangerouslySetInnerHTML/],
  ['innerHTML', /\.innerHTML\b/],
  ['outerHTML', /\.outerHTML\b/],
  ['insertAdjacentHTML', /insertAdjacentHTML/],
  ['document.write', /document\s*\.\s*write(ln)?\s*\(/],
  ['eval', /(^|[^\w.])eval\s*\(/],
  ['new Function', /new\s+Function\s*\(/],
  ['Function()', /(^|[^\w.])Function\s*\(/],
  ['a string given to a timer', /\b(setTimeout|setInterval)\s*\(\s*['"`]/],
  ['window.open', /window\s*\.\s*open\s*\(/],
  [
    'an assignment to location',
    /\blocation(\s*\.\s*(href|assign|replace))?\s*(=[^=]|\.\s*(assign|replace)\s*\()/,
  ],
];

describe('the panel holds no script-running or markup-writing sink (R1)', () => {
  const sources = panelFiles().map((file) => ({
    file,
    text: readFileSync(join(PANEL, file), 'utf8'),
  }));

  it.each(SINKS)('has no %s', (_name, pattern) => {
    const found = sources.filter(({ text }) => pattern.test(text)).map(({ file }) => file);
    expect(found).toEqual([]);
  });

  it('catches each sink in a sample (so the scan cannot pass by finding nothing)', () => {
    const samples: Record<string, string> = {
      dangerouslySetInnerHTML: '<div dangerouslySetInnerHTML={{ __html: x }} />',
      innerHTML: 'el.innerHTML = x;',
      outerHTML: 'el.outerHTML = x;',
      insertAdjacentHTML: "el.insertAdjacentHTML('beforeend', x);",
      'document.write': 'document.write(x);',
      eval: 'eval(x);',
      'new Function': 'new Function(x)();',
      'Function()': 'Function(x)();',
      'a string given to a timer': "setTimeout('run()', 0);",
      'window.open': 'window.open(x);',
      'an assignment to location': 'location.href = x;',
    };
    for (const [name, pattern] of SINKS) {
      expect(pattern.test(samples[name] ?? ''), name).toBe(true);
    }
  });
});
