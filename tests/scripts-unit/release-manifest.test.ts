import { describe, expect, it } from 'vitest';
import { buildManifest, main, type ManifestDeps } from '../../scripts/release-manifest.ts';
import { sha256 } from '../../scripts/lib/zip-entries.ts';
import { buildZip } from './lib/zip.ts';

/** contracts/release-manifest.md and data-model.md ReleaseManifest (Feature 10). */

const REVISION = 'a'.repeat(40);
const vsix = buildZip({
  'extension/dist/extension.js': 'code',
  'extension/package.json': JSON.stringify({ version: '0.1.0', preview: true }),
});
const THIRD = [
  { name: 'zeta', version: '1.0.0', licence: 'MIT', source: 'nuget' as const, text: 't' },
  { name: 'react', version: '19.0.0', licence: 'MIT', source: 'npm' as const, text: 't' },
];
const input = { vsix, revision: REVISION, time: 1_780_000_000, thirdParty: THIRD };

describe('buildManifest', () => {
  const manifest = JSON.parse(buildManifest(input)) as Record<string, unknown>;

  it('has the fields in the order of the contract', () => {
    expect(Object.keys(manifest)).toEqual([
      'schemaVersion',
      'version',
      'preview',
      'revision',
      'buildTime',
      'package',
      'entries',
      'thirdParty',
    ]);
    expect(manifest['schemaVersion']).toBe(1);
    expect(manifest['version']).toBe('0.1.0');
    expect(manifest['preview']).toBe(true);
    expect(manifest['revision']).toBe(REVISION);
    expect(manifest['buildTime']).toBe('2026-05-28T20:26:40Z');
  });

  it('describes the package and every entry, sorted by path', () => {
    expect(manifest['package']).toEqual({
      name: 'outboundlens-0.1.0.vsix',
      sha256: sha256(vsix),
    });
    expect(manifest['entries']).toEqual([
      { path: 'extension/dist/extension.js', size: 4, sha256: sha256(Buffer.from('code')) },
      expect.objectContaining({ path: 'extension/package.json' }),
    ]);
  });

  it('sorts the third-party list by source and name, without the licence texts', () => {
    expect(manifest['thirdParty']).toEqual([
      { name: 'react', version: '19.0.0', licence: 'MIT', source: 'npm' },
      { name: 'zeta', version: '1.0.0', licence: 'MIT', source: 'nuget' },
    ]);
  });

  it('gives the same bytes for the same input, ending in a newline', () => {
    expect(buildManifest(input)).toBe(buildManifest(input));
    expect(buildManifest(input).endsWith('}\n')).toBe(true);
  });

  it.each(['/etc/x', '../x', 'a/../b', 'C:/x'])('refuses the entry path %s', (name) => {
    const bad = buildZip({ [name]: 'x', 'extension/package.json': '{"version":"0.1.0"}' });
    expect(() => buildManifest({ ...input, vsix: bad })).toThrow(/path/);
  });
});

describe('the command', () => {
  const deps = (dirty: boolean, over: Partial<ManifestDeps> = {}) => {
    const written: Record<string, string> = {};
    const all: ManifestDeps = {
      readPackage: () => vsix,
      revision: () => REVISION,
      commitTime: () => 1_780_000_000,
      isDirty: () => dirty,
      thirdParty: () => THIRD,
      write: (name, content) => {
        written[name] = content;
      },
      ...over,
    };
    return { all, written };
  };

  it('writes the manifest beside the package', () => {
    const { all, written } = deps(false);
    expect(main([], all, () => undefined)).toBe(0);
    expect(Object.keys(written)).toEqual(['outboundlens-0.1.0.manifest.json']);
  });

  it('refuses uncommitted changes, unless told, and then says the revision is local', () => {
    const lines: string[] = [];
    const refused = deps(true);
    expect(main([], refused.all, (l) => lines.push(l))).toBe(1);
    expect(refused.written).toEqual({});
    expect(lines.join()).toContain('uncommitted');

    const allowed = deps(true);
    expect(main(['--allow-dirty'], allowed.all, () => undefined)).toBe(0);
    expect(Object.values(allowed.written)[0]).toContain('"revision": "local"');
  });

  it('stops with 2 when there is no package', () => {
    const missing = deps(false, {
      readPackage: () => {
        throw new Error('no package');
      },
    });
    expect(main([], missing.all, () => undefined)).toBe(2);
  });
});
