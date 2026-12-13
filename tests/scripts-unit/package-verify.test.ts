import { describe, expect, it } from 'vitest';
import {
  listZipEntries,
  MAX_PACKAGE_BYTES,
  verifyVsix,
  verifyVsixEntries,
} from '../../scripts/package-verify.ts';
import { buildZip } from './lib/zip.ts';

/** VSIX content rules (FR-030, contracts/developer-commands.md `package:verify`). */

const GOOD = [
  '[Content_Types].xml',
  'extension.vsixmanifest',
  'extension/package.json',
  'extension/readme.md',
  'extension/LICENSE.txt',
  'extension/changelog.md',
  'extension/THIRD-PARTY-NOTICES.md',
  'extension/media/icon.png',
  'extension/dist/extension.js',
  'extension/dist/webview/main.js',
  'extension/dist/webview/main.css',
  'extension/dist/analyzer/OutboundLens.Analyzer.dll',
  'extension/dist/analyzer/OutboundLens.Analyzer.Core.dll',
  'extension/dist/analyzer/OutboundLens.Analyzer.runtimeconfig.json',
];

describe('listZipEntries', () => {
  it('lists every entry name from the central directory', () => {
    const zip = buildZip(Object.fromEntries(GOOD.map((name) => [name, `content of ${name}`])));
    expect(listZipEntries(zip)).toEqual(GOOD);
  });

  it('rejects data that is not a zip archive', () => {
    expect(() => listZipEntries(Buffer.from('not a zip'))).toThrow(/zip/i);
  });
});

describe('verifyVsixEntries', () => {
  it('accepts a VSIX with exactly the required content', () => {
    expect(verifyVsixEntries(GOOD)).toEqual([]);
  });

  it('accepts LICENSE with or without an extension', () => {
    const entries = GOOD.map((e) => (e === 'extension/LICENSE.txt' ? 'extension/LICENSE' : e));
    expect(verifyVsixEntries(entries)).toEqual([]);
  });

  it.each([
    'extension/dist/extension.js',
    'extension/dist/analyzer/OutboundLens.Analyzer.dll',
    'extension/LICENSE.txt',
    'extension/changelog.md',
    'extension/THIRD-PARTY-NOTICES.md',
    'extension/media/icon.png',
  ])('requires %s', (missing) => {
    expect(verifyVsixEntries(GOOD.filter((e) => e !== missing))).toEqual([
      `missing: ${missing.replace('.txt', '')}`,
    ]);
  });

  it('requires at least one Webview asset', () => {
    const problems = verifyVsixEntries(
      GOOD.filter((e) => !e.startsWith('extension/dist/webview/')),
    );
    expect(problems).toEqual(['missing: extension/dist/webview/*']);
  });

  it.each([
    'extension/src/extension.ts',
    'extension/tests/x.js',
    'extension/node_modules/react/index.js',
    'extension/fixtures/basic-webapi/appsettings.json',
    'extension/dist/extension.js.map',
    'extension/dist/types.ts',
  ])('forbids %s', (entry) => {
    expect(verifyVsixEntries([...GOOD, entry])).toEqual([`forbidden: ${entry}`]);
  });

  it('allows TypeScript declaration-like names only when they are not .ts sources', () => {
    expect(verifyVsixEntries([...GOOD, 'extension/dist/webview/main.js.LEGAL.txt'])).toEqual([]);
  });
});

describe('the panel folder of the package (Feature 9, FR-003)', () => {
  it.each([
    'extension/dist/webview/extra.js',
    'extension/dist/webview/index.html',
    'extension/dist/webview/chunk-1.js',
    'extension/dist/webview/nested/main.js',
    'extension/dist/webview/main.js.map',
    'extension/dist/webview/main.css.map',
  ])('allows nothing but the built panel files: %s is refused', (entry) => {
    const problems = verifyVsixEntries([...GOOD, entry]);
    expect(problems.length).toBeGreaterThan(0);
    expect(problems.join('\n')).toContain(entry);
  });

  it('accepts exactly the three built files', () => {
    expect(
      verifyVsixEntries([
        ...GOOD.filter((e) => !e.startsWith('extension/dist/webview/')),
        'extension/dist/webview/main.js',
        'extension/dist/webview/main.css',
        'extension/dist/webview/main.js.LEGAL.txt',
      ]),
    ).toEqual([]);
  });

  it('does not require the legal file (the build writes it only when it has something to say)', () => {
    expect(verifyVsixEntries(GOOD)).toEqual([]);
  });
});

describe('what else must not ship (Feature 10, spec FR-003)', () => {
  it.each([
    'extension/dist/analyzer/OutboundLens.Analyzer.pdb',
    'extension/dist/analyzer/notes.txt',
    'extension/media/screenshot.png',
    'extension/extra.md',
  ])('refuses %s, which is not on the allowed list', (entry) => {
    expect(verifyVsixEntries([...GOOD, entry])).toEqual([expect.stringContaining(entry)]);
  });
});

describe('verifyVsix: the content of the package', () => {
  const expected = { version: '0.1.0', leaks: { userNames: ['jsmith'], folders: [] } };
  const content = (over: Record<string, string> = {}) =>
    buildZip(
      {
        ...Object.fromEntries(GOOD.map((name) => [name, 'clean'])),
        'extension/package.json': JSON.stringify({ version: '0.1.0', preview: true }),
        ...over,
      },
      { deflate: true },
    );

  it('accepts a clean package', () => {
    expect(verifyVsix(content(), expected)).toEqual([]);
  });

  it.each(['C:\\agent\\obj\\a.pdb', '/home/someone/a', '/Users/someone/a', 'jsmith'])(
    'names the entry that holds the machine path %s, though it is compressed',
    (text) => {
      const problems = verifyVsix(
        content({ 'extension/dist/analyzer/OutboundLens.Analyzer.dll': text }),
        expected,
      );
      expect(problems).toEqual([
        expect.stringContaining('extension/dist/analyzer/OutboundLens.Analyzer.dll'),
      ]);
    },
  );

  it('lets a listed exemption pass, with its reason', () => {
    const vsix = content({ 'extension/dist/extension.js': '/home/x' });
    expect(
      verifyVsix(vsix, {
        ...expected,
        exempt: { 'extension/dist/extension.js': 'a documented example' },
      }),
    ).toEqual([]);
  });

  it('fails over the size limit', () => {
    const big = Buffer.concat([content(), Buffer.alloc(0)]);
    expect(MAX_PACKAGE_BYTES).toBe(15_728_640);
    expect(verifyVsix(big, { ...expected, maxBytes: 100 })).toEqual([
      expect.stringContaining('larger than'),
    ]);
  });

  it.each([
    [{ version: '0.2.0', preview: true }, '0.2.0'],
    [{ version: '0.1.0' }, 'preview'],
  ])('reads the manifest inside the package: %o', (manifest, word) => {
    const problems = verifyVsix(
      content({ 'extension/package.json': JSON.stringify(manifest) }),
      expected,
    );
    expect(problems).toEqual([expect.stringContaining(word)]);
  });
});
