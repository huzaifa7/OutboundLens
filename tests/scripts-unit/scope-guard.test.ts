import { readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { describe, expect, it } from 'vitest';
import { root } from './lib/workflows.ts';

/**
 * F0 scope guard (FR-032, US4-AS5, quickstart.md §6): no Roslyn, no analysis methods beyond health,
 * and no repository file access from the extension host or the Webview.
 */

function files(dir: string, accept: (name: string) => boolean): string[] {
  const out: string[] = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (['node_modules', 'bin', 'obj', 'dist', '.git', 'fixtures'].includes(entry.name)) continue;
    const path = join(dir, entry.name);
    if (entry.isDirectory()) out.push(...files(path, accept));
    else if (accept(entry.name)) out.push(path);
  }
  return out;
}

describe('F0 scope guard', () => {
  it('references no Microsoft.CodeAnalysis package (FR-032)', () => {
    const projects = files(root, (n) => n.endsWith('.csproj') || n === 'Directory.Packages.props');
    expect(projects.length).toBeGreaterThan(0);
    const offenders = projects.filter((p) =>
      readFileSync(p, 'utf8').includes('Microsoft.CodeAnalysis'),
    );
    expect(offenders.map((p) => relative(root, p))).toEqual([]);
  });

  it('lets the analyzer dispatch only the health method', () => {
    const dispatcher = readFileSync(
      join(root, 'src/analyzer/src/OutboundLens.Analyzer.Core/RequestDispatcher.cs'),
      'utf8',
    );
    const methods = [...dispatcher.matchAll(/public const string (\w+)Method = "([^"]+)";/g)].map(
      (m) => m[2],
    );
    expect(methods).toEqual(['health']);
    const schema = JSON.parse(
      readFileSync(join(root, 'src/contracts/schemas/analyzer-request.schema.json'), 'utf8'),
    ) as { properties: { method: { enum: string[] } } };
    expect(schema.properties.method.enum).toEqual(['health']);
  });

  it('gives the extension host and the Webview no file system access', () => {
    const sources = [
      ...files(join(root, 'src/extension/src'), (n) => /\.tsx?$/.test(n)),
      ...files(join(root, 'src/webview/src'), (n) => /\.tsx?$/.test(n)),
    ];
    expect(sources.length).toBeGreaterThan(0);
    const forbidden = /workspace\.fs\b|workspace\.findFiles\b|['"](node:)?fs(\/promises)?['"]/;
    const offenders = sources.filter((p) => forbidden.test(readFileSync(p, 'utf8')));
    expect(offenders.map((p) => relative(root, p))).toEqual([]);
  });
});
