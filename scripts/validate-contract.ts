/**
 * Validates JSON documents against a contract schema using the generated Ajv validators.
 *
 *   node scripts/validate-contract.ts <schema-name> < documents.jsonl
 *
 * Reads one JSON document per stdin line and writes one result line per document:
 * `{"valid":true}` or `{"valid":false,"errors":[{"instancePath","keyword"}]}`; a line that is
 * not JSON yields `{"valid":false,"errors":[{"instancePath":"","keyword":"json"}]}`. Error output
 * never contains the documents themselves. The analyzer's C# tests use this as their schema
 * oracle, so both languages are checked against the same generated validators.
 *
 * Exit codes: 0 when every document was processed, 2 for an unknown schema name.
 */
import { readFileSync } from 'node:fs';
import { SCHEMA_NAMES, validators, type SchemaName } from '../src/contracts/src/index.ts';
import { isMain } from './lib/is-main.ts';

export interface ContractResult {
  valid: boolean;
  errors?: { instancePath: string; keyword: string }[];
}

export function isSchemaName(name: string | undefined): name is SchemaName {
  return (SCHEMA_NAMES as readonly (string | undefined)[]).includes(name);
}

export function validateLines(schema: SchemaName, input: string): ContractResult[] {
  const validate = validators[schema];
  return input
    .split('\n')
    .map((line) => line.replace(/\r$/, ''))
    .filter((line) => line.trim() !== '')
    .map((line): ContractResult => {
      let document: unknown;
      try {
        document = JSON.parse(line);
      } catch {
        return { valid: false, errors: [{ instancePath: '', keyword: 'json' }] };
      }
      if (validate(document)) return { valid: true };
      return {
        valid: false,
        errors: (validate.errors ?? []).map((e) => ({
          instancePath: e.instancePath,
          keyword: e.keyword,
        })),
      };
    });
}

export function main(
  argv: readonly string[],
  input: string,
  write: (line: string) => void,
): number {
  const schema = argv[0];
  if (!isSchemaName(schema)) {
    write(`usage: validate-contract <${SCHEMA_NAMES.join('|')}>`);
    return 2;
  }
  for (const result of validateLines(schema, input)) write(JSON.stringify(result));
  return 0;
}

if (isMain(import.meta.url)) {
  process.exitCode = main(process.argv.slice(2), readFileSync(0, 'utf8'), (line) => {
    process.stdout.write(`${line}\n`);
  });
}
