import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { AGGREGATES, runAggregate } from '../../scripts/aggregate.ts';

/** Root aggregate commands (contracts/developer-commands.md). */

const root = resolve(import.meta.dirname, '../..');
const manifestScripts = (
  JSON.parse(readFileSync(join(root, 'package.json'), 'utf8')) as {
    scripts: Record<string, string>;
  }
).scripts;

async function run(
  name: string,
  scripts: Record<string, string>,
  exitCodes: Record<string, number> = {},
): Promise<{ code: number; ran: string[]; lines: string[] }> {
  const ran: string[] = [];
  const lines: string[] = [];
  const code = await runAggregate(
    name,
    scripts,
    (script) => {
      ran.push(script);
      return Promise.resolve(exitCodes[script] ?? 0);
    },
    (line) => lines.push(line),
  );
  return { code, ran, lines };
}

const all = (name: string): Record<string, string> =>
  Object.fromEntries((AGGREGATES[name] ?? []).map((step) => [step, 'x']));

describe('aggregate commands', () => {
  it('every step of every aggregate is a script in package.json', () => {
    for (const [name, steps] of Object.entries(AGGREGATES)) {
      expect(manifestScripts[name], name).toBe(`node scripts/aggregate.ts ${name}`);
      for (const step of steps) expect(manifestScripts[step], `${name} → ${step}`).toBeDefined();
    }
  });

  it('runs the steps in order and succeeds when all do', async () => {
    const result = await run('test', all('test'));
    expect(result.code).toBe(0);
    expect(result.ran).toEqual(AGGREGATES['test']);
  });

  it('stops at the first failing step with its exit code', async () => {
    const result = await run('build', all('build'), { 'build:analyzer': 3 });
    expect(result.code).toBe(3);
    expect(result.ran).toEqual(['contracts:generate', 'build:analyzer']);
    expect(result.lines.at(-1)).toBe('[build] build:analyzer failed with exit code 3');
  });

  it('fails, rather than skipping, when a component script is missing (T094)', async () => {
    const scripts = all('check');
    delete scripts['lint'];
    const result = await run('check', scripts);
    expect(result.code).toBe(1);
    expect(result.ran).toEqual(['format:check']);
    expect(result.lines.at(-1)).toBe('[check] lint is not defined in package.json');
  });

  it('rejects an unknown aggregate', async () => {
    const result = await run('deploy', {});
    expect(result.code).toBe(1);
    expect(result.ran).toEqual([]);
  });
});
