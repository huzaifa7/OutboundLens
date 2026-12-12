import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  EXCLUDED_DIRECTORIES,
  GENERATED_SUFFIXES,
  isRelevantChange,
  relativeTo,
} from '../../src/extension/src/scan/change-filter.ts';

const analyzerSource = join(import.meta.dirname, '..', '..', 'src', 'analyzer', 'src');

describe('which changes the scan would notice (FR-025)', () => {
  it.each(
    [
      'appsettings.json',
      'src/Api/appsettings.Production.json',
      'src/Api/AppSettings.JSON',
      'web.config',
      'src/Web/web.Release.config',
      'app.config',
      'src/Tool/App.Debug.config',
      'src/Api/Program.cs',
      'src/Api/Api.csproj',
      'src/Lib/Lib.fsproj',
      'src/Lib/Lib.vbproj',
      'Directory.Build.props',
      'src/directory.build.props',
      'Src/Api/PROGRAM.CS',
    ].map((p) => [p]),
  )('counts a change to %s', (path) => {
    expect(isRelevantChange(path)).toBe(true);
  });

  it.each([
    'src/Api/bin/Debug/appsettings.json',
    'src/Api/obj/Api.csproj',
    'src/Api/OBJ/Program.cs',
    'publish/appsettings.json',
    'artifacts/x.cs',
    'TestResults/a.cs',
    'node_modules/pkg/index.cs',
    'packages/Lib/Lib.csproj',
    'vendor/lib/a.cs',
    '.git/hooks/x.cs',
    '.vs/config/applicationhost.config',
    '.vscode/settings.json',
    '.idea/a.cs',
    'src/Api/Model.g.cs',
    'src/Api/Model.g.i.cs',
    'src/Api/Model.generated.cs',
    'src/Api/Form1.Designer.cs',
    'src/Api/appsettings.generated.json',
  ])('does not count a change to %s', (path) => {
    expect(isRelevantChange(path)).toBe(false);
  });

  it.each([
    'README.md',
    'src/Api/Program.cs.bak',
    'src/Api/notes.txt',
    'src/Api/settings.json',
    'src/Api/Program.csx',
    'src/Api/binary.cs/readme.md',
  ])('does not count a file of a kind the scan does not read: %s', (path) => {
    expect(isRelevantChange(path)).toBe(false);
  });

  it('counts a file that Git ignores, because the scan reads it', () => {
    // The check never asks Git: a path under a folder that a .gitignore names is judged by name alone.
    expect(isRelevantChange('local/appsettings.Development.json')).toBe(true);
  });

  it('reads both kinds of slash', () => {
    expect(isRelevantChange('src\\Api\\bin\\Program.cs')).toBe(false);
    expect(isRelevantChange('src\\Api\\Program.cs')).toBe(true);
  });

  it('judges only the part inside the workspace folder', () => {
    // The folder itself may sit under a "vendor" or "bin" folder of the developer's own.
    const inside = relativeTo('C:\\work\\vendor\\shop', 'C:\\work\\vendor\\shop\\src\\Program.cs');
    expect(inside).toBe('src/Program.cs');
    expect(isRelevantChange(inside ?? '')).toBe(true);
    expect(relativeTo('/home/me/bin/shop', '/home/me/bin/shop/src/a.cs')).toBe('src/a.cs');
  });

  it('says nothing of a path outside the folder', () => {
    expect(relativeTo('/home/me/shop', '/home/me/other/a.cs')).toBeUndefined();
    expect(relativeTo('/home/me/shop', '/home/me/shop')).toBeUndefined();
    expect(relativeTo('/home/me/shop', '/home/me/shopping/a.cs')).toBeUndefined();
  });
});

describe('the lists match the analyzer (research R3)', () => {
  const read = (...parts: string[]): string => readFileSync(join(analyzerSource, ...parts), 'utf8');

  const quoted = (text: string): string[] =>
    [...text.matchAll(/"((?:[^"\\]|\\.)*)"/g)].map((m) => m[1] ?? '');

  it('excludes the folders that the analyzer leaves out', () => {
    const walker = read('OutboundLens.Analyzer.Configuration', 'Files', 'WorkspaceWalker.cs');
    const block = /_excludedDirectories = new\([^)]*\)\s*\{([^}]*)\}/s.exec(walker)?.[1] ?? '';
    const analyzer = quoted(block);

    expect(analyzer.length).toBeGreaterThan(5);
    expect([...EXCLUDED_DIRECTORIES].sort()).toEqual([...analyzer].sort());
  });

  it('skips the file names that the analyzer treats as generated', () => {
    const selection = read('OutboundLens.Analyzer.Source', 'Selection', 'SourceSelection.cs');
    const block = /_generatedSuffixes\s*=\s*\[([^\]]*)\]/s.exec(selection)?.[1] ?? '';
    const analyzer = quoted(block);

    expect(analyzer.length).toBeGreaterThan(2);
    expect([...GENERATED_SUFFIXES].sort()).toEqual([...analyzer].sort());
  });
});
