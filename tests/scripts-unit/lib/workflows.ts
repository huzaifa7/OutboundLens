import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { parse as parseYaml } from 'yaml';

export const root = resolve(import.meta.dirname, '../../..');
export const workflowDir = join(root, '.github/workflows');

export type Yaml = Record<string, unknown>;

export function readYaml(relativePath: string): Yaml {
  const path = join(root, relativePath);
  if (!existsSync(path)) throw new Error(`${relativePath} does not exist`);
  return parseYaml(readFileSync(path, 'utf8'), { version: '1.2' }) as Yaml;
}

export function workflowFiles(): string[] {
  if (!existsSync(workflowDir)) return [];
  return readdirSync(workflowDir).filter((f) => /\.ya?ml$/.test(f));
}

export function workflowText(file: string): string {
  return readFileSync(join(workflowDir, file), 'utf8');
}

export const asRecord = (value: unknown): Yaml =>
  value !== null && typeof value === 'object' && !Array.isArray(value) ? (value as Yaml) : {};

export function jobs(workflow: Yaml): Record<string, Yaml> {
  return Object.fromEntries(
    Object.entries(asRecord(workflow['jobs'])).map(([k, v]) => [k, asRecord(v)]),
  );
}

export function steps(job: Yaml): Yaml[] {
  const s = job['steps'];
  return Array.isArray(s) ? s.map(asRecord) : [];
}

/** Every `uses:` value anywhere in a parsed workflow. */
export function usesValues(node: unknown): string[] {
  if (Array.isArray(node)) return node.flatMap(usesValues);
  if (node !== null && typeof node === 'object') {
    return Object.entries(node).flatMap(([key, value]) =>
      key === 'uses' && typeof value === 'string' ? [value] : usesValues(value),
    );
  }
  return [];
}
