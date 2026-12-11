import { readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { describe, expect, it } from 'vitest';
import { root } from './lib/workflows.ts';

/**
 * Scope guard: Roslyn only in source discovery and only to parse, no analyzer methods beyond health
 * and the two scans, no repository file access from the extension host or the Webview, and no
 * environment or network access from the analyzer (F1 FR-013, F2 FR-022).
 */

const SOURCE_PROJECT = 'src/analyzer/src/OutboundLens.Analyzer.Source';
const ATTRIBUTION_PROJECT = 'src/analyzer/src/OutboundLens.Analyzer.Attribution';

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

const posix = (path: string): string => path.replaceAll('\\', '/');

/**
 * The code of a C# file without its comments and literals: the pattern catalogue has to name the APIs
 * it looks for, and naming one is not using it.
 */
function codeOnly(text: string): string {
  const literalOrComment =
    /\/\/[^\n]*|\/\*[\s\S]*?\*\/|("{3,})[\s\S]*?\1|(?:\$@|@\$|@)"(?:""|[^"])*"|\$?"(?:\\.|[^"\\\n])*"|'(?:\\.|[^'\\\n])+'/g;
  return text.replace(literalOrComment, ' ');
}

function analyzerSources(): { path: string; text: string }[] {
  const sources = files(join(root, 'src/analyzer/src'), (n) => n.endsWith('.cs'));
  expect(sources.length).toBeGreaterThan(0);
  return sources.map((p) => ({ path: posix(relative(root, p)), text: readFileSync(p, 'utf8') }));
}

function analyzerSourcesMatching(pattern: RegExp): string[] {
  return analyzerSources()
    .filter((source) => pattern.test(codeOnly(source.text)))
    .map((source) => source.path);
}

describe('scope guard', () => {
  it('references Roslyn only from the source discovery project', () => {
    const projects = files(root, (n) => n.endsWith('.csproj') || n === 'Directory.Packages.props');
    expect(projects.length).toBeGreaterThan(0);
    const referencing = projects
      .filter((p) => readFileSync(p, 'utf8').includes('Microsoft.CodeAnalysis'))
      .map((p) => posix(relative(root, p)))
      .sort();
    expect(referencing).toEqual([
      'Directory.Packages.props',
      `${SOURCE_PROJECT}/OutboundLens.Analyzer.Source.csproj`,
    ]);
  });

  it('never builds, loads or runs repository code in source discovery (F2 FR-022)', () => {
    const forbidden =
      /\b(Assembly\.Load\w*|AssemblyLoadContext|Microsoft\.Build|MSBuildWorkspace|\w*GeneratorDriver|DiagnosticAnalyzer|ProcessStartInfo|Process\.Start)\b/;
    expect(analyzerSourcesMatching(forbidden).filter((p) => p.startsWith(SOURCE_PROJECT))).toEqual(
      [],
    );
  });

  it('never builds, evaluates or runs repository code in attribution (F3 FR-008)', () => {
    const forbidden =
      /(CodeAnalysis|Assembly\.Load\w*|AssemblyLoadContext|Microsoft\.Build|MSBuildWorkspace|ProcessStartInfo|Process\.Start)/;
    expect(
      analyzerSourcesMatching(forbidden).filter((p) => p.startsWith(ATTRIBUTION_PROJECT)),
    ).toEqual([]);
  });

  it('ignores literals and comments, but not code, when looking for banned APIs', () => {
    const sample = [
      'var a = "HttpClient"; // Socket',
      'var b = @"C:\\x ""Dns""";',
      'var c = """ TcpClient """;',
      '/* WebRequest */ var d = 1;',
    ].join('\n');
    expect(codeOnly(sample)).not.toMatch(/HttpClient|Socket|Dns|TcpClient|WebRequest/);
    expect(codeOnly('var x = new HttpClient("a//b");')).toContain('new HttpClient(');
  });

  it('lets the analyzer dispatch only health and the two scans', () => {
    const dispatcher = readFileSync(
      join(root, 'src/analyzer/src/OutboundLens.Analyzer.Core/RequestDispatcher.cs'),
      'utf8',
    );
    const methods = [...dispatcher.matchAll(/public const string (\w+)Method = "([^"]+)";/g)].map(
      (m) => m[2],
    );
    expect(methods).toEqual(['health', 'scanConfiguration', 'scanWorkspace']);
    const schema = JSON.parse(
      readFileSync(join(root, 'src/contracts/schemas/analyzer-request.schema.json'), 'utf8'),
    ) as { $defs: Record<string, { properties: { method: { const: string } } }> };
    expect(Object.values(schema.$defs).flatMap((d) => d.properties.method.const)).toEqual([
      'health',
      'scanConfiguration',
      'scanWorkspace',
    ]);
  });

  /** The one exception: the host compares evidence files with what was scanned (ADR 0007). */
  const EVIDENCE_FILES = 'src/extension/src/scan/file-fingerprints.ts';

  it('gives the extension host and the Webview no file system access, but for one file', () => {
    const sources = [
      ...files(join(root, 'src/extension/src'), (n) => /\.tsx?$/.test(n)),
      ...files(join(root, 'src/webview/src'), (n) => /\.tsx?$/.test(n)),
    ];
    expect(sources.length).toBeGreaterThan(0);
    const forbidden = /workspace\.fs\b|workspace\.findFiles\b|['"](node:)?fs(\/promises)?['"]/;
    const offenders = sources.filter((p) => forbidden.test(readFileSync(p, 'utf8')));
    expect(offenders.map((p) => relative(root, p).replaceAll('\\', '/'))).toEqual([EVIDENCE_FILES]);
  });

  it('lets that file read and never change anything', () => {
    const source = readFileSync(join(root, EVIDENCE_FILES), 'utf8');
    const imports = [...source.matchAll(/import\s*\{([^}]*)\}\s*from\s*['"]node:fs[^'"]*['"]/g)];
    const names = imports.flatMap((m) => (m[1] ?? '').split(',').map((name) => name.trim()));
    expect(names.sort()).toEqual(['readFile', 'realpath', 'stat']);
    // No other way in: no default, namespace or dynamic import of the file system.
    expect(source.match(/node:fs/g)).toHaveLength(imports.length);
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
    expect(analyzerSourcesMatching(/new ConfigurationFinding\b/)).toEqual([
      'src/analyzer/src/OutboundLens.Analyzer.Configuration/Masking/FindingFactory.cs',
    ]);
  });

  it('creates source findings only in the source finding factory, which masks them', () => {
    expect(analyzerSourcesMatching(/new SourceFinding\b/)).toEqual([
      'src/analyzer/src/OutboundLens.Analyzer.Source/Findings/SourceFindingFactory.cs',
    ]);
  });
});
