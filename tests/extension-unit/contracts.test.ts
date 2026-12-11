import { readdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { SCHEMA_NAMES, validators, type SchemaName } from '@outboundlens/contracts';

/** Contract conformance (FR-021, FR-021a, FR-022; contracts/domain-records.md rules 2 and 8). */

const contractsDir = resolve(import.meta.dirname, '../../src/contracts');
const schemaDir = join(contractsDir, 'schemas');
const exampleDir = (kind: 'valid' | 'invalid'): string => join(contractsDir, 'examples', kind);

function examples(kind: 'valid' | 'invalid'): [string, SchemaName, unknown][] {
  return readdirSync(exampleDir(kind))
    .filter((f) => f.endsWith('.json'))
    .map((file) => {
      const name = file.split('--')[0] as SchemaName;
      return [
        file,
        name,
        JSON.parse(readFileSync(join(exampleDir(kind), file), 'utf8')) as unknown,
      ];
    });
}

function schemas(): [string, Record<string, unknown>][] {
  return readdirSync(schemaDir)
    .filter((f) => f.endsWith('.schema.json'))
    .map((f) => [
      f,
      JSON.parse(readFileSync(join(schemaDir, f), 'utf8')) as Record<string, unknown>,
    ]);
}

/** Every subschema object, depth-first. */
function subschemas(node: unknown): Record<string, unknown>[] {
  if (Array.isArray(node)) return node.flatMap(subschemas);
  if (node === null || typeof node !== 'object') return [];
  const record = node as Record<string, unknown>;
  return [record, ...Object.values(record).flatMap(subschemas)];
}

describe('contract examples', () => {
  it('every example names a known schema', () => {
    for (const [file, name] of [...examples('valid'), ...examples('invalid')]) {
      expect(SCHEMA_NAMES, file).toContain(name);
    }
  });

  it.each(examples('valid'))('valid/%s passes %s', (_file, name, data) => {
    const validate = validators[name];
    expect(validate(data), JSON.stringify(validate.errors)).toBe(true);
  });

  it.each(examples('invalid'))('invalid/%s fails %s', (_file, name, data) => {
    expect(validators[name](data)).toBe(false);
  });

  it('covers every schema with at least one valid example', () => {
    const covered = new Set(examples('valid').map(([, name]) => name));
    expect(SCHEMA_NAMES.filter((n) => !covered.has(n))).toEqual([]);
  });
});

describe('schema rules', () => {
  const FORBIDDEN = /^(callers|callees|callGraph|executionPath|reachable|runtime.*)$/i;
  // HealthResult.runtimeVersion reports the analyzer's .NET runtime; it is not a runtime-reachability field.
  const ALLOWED = new Set(['runtimeVersion']);

  it.each(schemas())('%s defines no internal-code-graph property (rule 2)', (_file, schema) => {
    const names = subschemas(schema).flatMap((s) =>
      s['properties'] !== null && typeof s['properties'] === 'object'
        ? Object.keys(s['properties'])
        : [],
    );
    expect(names.filter((n) => FORBIDDEN.test(n) && !ALLOWED.has(n))).toEqual([]);
  });

  it.each(schemas())(
    '%s sets additionalProperties: false on every object schema',
    (_file, schema) => {
      const open = subschemas(schema).filter(
        (s) =>
          s['type'] === 'object' &&
          s['properties'] !== undefined &&
          s['additionalProperties'] !== false,
      );
      expect(open.map((s) => Object.keys(s['properties'] as object))).toEqual([]);
    },
  );

  it.each(schemas())(
    '%s has a urn:outboundlens:schema:<name>:v1 $id and JSON Schema 2020-12',
    (file, schema) => {
      expect(schema['$id']).toBe(`urn:outboundlens:schema:${file.replace('.schema.json', '')}:v1`);
      expect(schema['$schema']).toBe('https://json-schema.org/draft/2020-12/schema');
    },
  );
});

describe('graph view state', () => {
  const moved = (count: number): unknown => ({
    protocolVersion: '1.6',
    type: 'webview/saveGraphView',
    payload: {
      view: 'graph',
      moved: Array.from({ length: count }, () => ({ id: '0'.repeat(32), x: 0, y: 0 })),
    },
  });

  it('holds at most 5,000 moved nodes', () => {
    expect(validators['webview-message'](moved(5000))).toBe(true);
    expect(validators['webview-message'](moved(5001))).toBe(false);
  });
});
