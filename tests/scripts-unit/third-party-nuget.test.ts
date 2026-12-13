import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
  mitNoticeFromSource,
  notices,
  nugetComponents,
  unlisted,
} from '../../scripts/third-party.ts';

/** The NuGet packages shipped in the analyzer folder, and the notices file (Feature 10, research R14). */

const DEPS = {
  libraries: {
    'OutboundLens.Analyzer/0.1.0': { type: 'project' },
    'Microsoft.CodeAnalysis.CSharp/5.12.0': { type: 'package' },
    'Bare.Package/1.0.0': { type: 'package' },
  },
  targets: {
    '.NETCoreApp,Version=v10.0': {
      'OutboundLens.Analyzer/0.1.0': { runtime: { 'OutboundLens.Analyzer.dll': {} } },
      'Microsoft.CodeAnalysis.CSharp/5.12.0': {
        runtime: { 'lib/net10.0/Microsoft.CodeAnalysis.CSharp.dll': {} },
      },
      'Bare.Package/1.0.0': { runtime: { 'lib/net10.0/Bare.Package.dll': {} } },
    },
  },
};

let temp: string | undefined;
afterEach(() => {
  if (temp !== undefined) rmSync(temp, { recursive: true, force: true });
  temp = undefined;
});

function packages(): string {
  temp = mkdtempSync(path.join(tmpdir(), 'outboundlens-nuget-'));
  const add = (folder: string, nuspec: string): void => {
    const at = path.join(temp ?? '', folder);
    mkdirSync(at, { recursive: true });
    writeFileSync(path.join(at, `${folder.split('/')[0] ?? ''}.nuspec`), nuspec);
  };
  add(
    'microsoft.codeanalysis.csharp/5.12.0',
    '<package><metadata><license type="expression">MIT</license><copyright>(c) Microsoft. All rights reserved.</copyright></metadata></package>',
  );
  add('bare.package/1.0.0', '<package><metadata></metadata></package>');
  return temp;
}

describe('nugetComponents', () => {
  it('takes each package of the dependency list with the licence of its nuspec', () => {
    const [bare, roslyn] = nugetComponents(DEPS, packages());
    expect(roslyn).toMatchObject({
      name: 'Microsoft.CodeAnalysis.CSharp',
      version: '5.12.0',
      licence: 'MIT',
      source: 'nuget',
    });
    expect(roslyn?.text).toContain('(c) Microsoft. All rights reserved.');
    expect(roslyn?.text).toContain('Permission is hereby granted');
    expect(bare).toMatchObject({ name: 'Bare.Package', licence: '?' });
  });
});

describe('a shipped assembly', () => {
  it('that no listed package accounts for is named', () => {
    const shipped = [
      'OutboundLens.Analyzer.dll',
      'Microsoft.CodeAnalysis.CSharp.dll',
      'Stray.dll',
      'Bare.Package.dll',
    ];
    const listed = nugetComponents(DEPS, packages()).filter((c) => c.licence !== '?');
    expect(unlisted(shipped, DEPS, listed)).toEqual(['Stray.dll', 'Bare.Package.dll']);
  });
});

describe('the notices file', () => {
  it('is made from the list, with every licence text', () => {
    const text = notices([
      {
        name: 'react',
        version: '19.0.0',
        licence: 'MIT',
        source: 'npm',
        text: 'React licence text',
      },
      { name: 'Some.Lib', version: '1.0.0', licence: 'MIT', source: 'nuget', text: 'Lib text' },
    ]);
    expect(text).toContain('| react | 19.0.0 | MIT | npm |');
    expect(text).toContain('| Some.Lib | 1.0.0 | MIT | nuget |');
    expect(text).toContain('React licence text');
    expect(text).toContain('Lib text');
  });
});

describe('an MIT package that ships no licence file', () => {
  const folder = (source: string): string => {
    temp = mkdtempSync(path.join(tmpdir(), 'outboundlens-npm-'));
    writeFileSync(path.join(temp, 'package.json'), '{"license":"MIT","main":"index.js"}');
    writeFileSync(path.join(temp, 'index.js'), source);
    return temp;
  };

  it('is given the copyright line of its own source with the MIT terms', () => {
    const text = mitNoticeFromSource(folder('/**\n * Copyright (c) Meta Platforms, Inc.\n */\n'));
    expect(text).toContain('Copyright (c) Meta Platforms, Inc.');
    expect(text).toContain('Permission is hereby granted');
  });

  it('gets no notice when its source names no holder, so the check fails on it', () => {
    expect(mitNoticeFromSource(folder('module.exports = 1;\n'))).toBe('');
  });
});
