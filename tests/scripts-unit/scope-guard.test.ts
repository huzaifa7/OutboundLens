import { readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { describe, expect, it } from 'vitest';
import { root } from './lib/workflows.ts';

/**
 * Scope guard: no Roslyn, no analyzer methods beyond health and configuration scanning, no repository
 * file access from the extension host or the Webview, and no environment or network access from the
 * analyzer (F1 FR-013).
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

function analyzerSources(): { path: string; text: string }[] {
  const sources = files(join(root, 'src/analyzer/src'), (n) => n.endsWith('.cs'));
  expect(sources.length).toBeGreaterThan(0);
  return sources.map((p) => ({ path: relative(root, p), text: readFileSync(p, 'utf8') }));
}

function analyzerSourcesMatching(pattern: RegExp): string[] {
  return analyzerSources()
    .filter((source) => pattern.test(source.text))
    .map((source) => source.path);
}

describe('scope guard', () => {
  it('references no Microsoft.CodeAnalysis package (FR-032)', () => {
    const projects = files(root, (n) => n.endsWith('.csproj') || n === 'Directory.Packages.props');
    expect(projects.length).toBeGreaterThan(0);
    const offenders = projects.filter((p) =>
      readFileSync(p, 'utf8').includes('Microsoft.CodeAnalysis'),
    );
    expect(offenders.map((p) => relative(root, p))).toEqual([]);
  });

  it('lets the analyzer dispatch only health and scanConfiguration', () => {
    const dispatcher = readFileSync(
      join(root, 'src/analyzer/src/OutboundLens.Analyzer.Core/RequestDispatcher.cs'),
      'utf8',
    );
    const methods = [...dispatcher.matchAll(/public const string (\w+)Method = "([^"]+)";/g)].map(
      (m) => m[2],
    );
    expect(methods).toEqual(['health', 'scanConfiguration']);
    const schema = JSON.parse(
      readFileSync(join(root, 'src/contracts/schemas/analyzer-request.schema.json'), 'utf8'),
    ) as { $defs: Record<string, { properties: { method: { const: string } } }> };
    expect(Object.values(schema.$defs).flatMap((d) => d.properties.method.const)).toEqual([
      'health',
      'scanConfiguration',
    ]);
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

  it('never reads environment variables in the analyzer (FR-013)', () => {
    expect(
      analyzerSourcesMatching(/\b(GetEnvironmentVariables?|ExpandEnvironmentVariables)\b/),
    ).toEqual([]);
  });

  it('never uses the network in the analyzer (FR-013)', () => {
    expect(
      analyzerSourcesMatching(/\b(HttpClient|WebRequest|Socket|TcpClient|UdpClient|Dns)\b/),
    ).toEqual([]);
  });

  it('creates configuration findings only in the finding factory, which masks them', () => {
    const creators = analyzerSourcesMatching(/new ConfigurationFinding\b/).map((p) =>
      p.replaceAll('\\', '/'),
    );
    expect(creators).toEqual([
      'src/analyzer/src/OutboundLens.Analyzer.Configuration/Masking/FindingFactory.cs',
    ]);
  });
});
