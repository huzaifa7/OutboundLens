import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { root } from './lib/workflows.ts';

interface Manifest {
  engines?: Record<string, string>;
  devDependencies?: Record<string, string>;
  main?: string;
  capabilities?: {
    untrustedWorkspaces?: { supported?: unknown };
    virtualWorkspaces?: unknown;
  };
  contributes?: {
    commands?: { command: string; title: string }[];
    configuration?: { properties?: Record<string, { scope?: string; type?: unknown }> };
  };
}

const manifestPath = join(root, 'src', 'extension', 'package.json');

function manifest(): Manifest {
  return JSON.parse(readFileSync(manifestPath, 'utf8')) as Manifest;
}

/** MAJOR.MINOR of a version or range such as `^1.149.0` or `1.146.0`. */
function majorMinor(range: string | undefined): [number, number] {
  const match = /(\d+)\.(\d+)\.\d+/.exec(range ?? '');
  expect(match, `not a version: ${String(range)}`).not.toBeNull();
  return [Number(match?.[1]), Number(match?.[2])];
}

describe('extension manifest policy', () => {
  it('exists', () => {
    expect(existsSync(manifestPath)).toBe(true);
  });

  it('lets only user or machine settings choose the .NET runtime (FR-023b)', () => {
    const setting = manifest().contributes?.configuration?.properties?.['outboundLens.dotnetPath'];
    expect(setting?.scope).toBe('machine');
  });

  it('is disabled in untrusted and virtual workspaces (FR-023c)', () => {
    const capabilities = manifest().capabilities;
    expect(capabilities?.untrustedWorkspaces?.supported).toBe(false);
    expect(capabilities?.virtualWorkspaces).toBe(false);
  });

  it('pins @types/vscode exactly, never above the minimum engine version (FR-027a)', () => {
    // @types/vscode is published some releases behind VS Code, so the typings may lag the engine but
    // must never be newer: that would allow API calls the declared minimum editor does not have.
    const m = manifest();
    const types = m.devDependencies?.['@types/vscode'];
    expect(types).toMatch(/^\d+\.\d+\.\d+$/);
    const [engineMajor, engineMinor] = majorMinor(m.engines?.['vscode']);
    const [typesMajor, typesMinor] = majorMinor(types);
    expect(typesMajor).toBe(engineMajor);
    expect(typesMinor).toBeLessThanOrEqual(engineMinor);
  });

  it('contributes the open command and loads the bundled entry point', () => {
    const m = manifest();
    expect(m.main).toBe('./dist/extension.js');
    expect(m.contributes?.commands).toContainEqual({
      command: 'outboundLens.open',
      title: 'OutboundLens: Open',
    });
  });

  it('treats warnings as errors in .NET and TypeScript lint (FR-015a)', () => {
    expect(readFileSync(join(root, 'Directory.Build.props'), 'utf8')).toMatch(
      /<TreatWarningsAsErrors>true<\/TreatWarningsAsErrors>/,
    );
    const scripts = (
      JSON.parse(readFileSync(join(root, 'package.json'), 'utf8')) as {
        scripts: Record<string, string>;
      }
    ).scripts;
    expect(scripts['lint']).toContain('--max-warnings 0');
  });
});

/** What the Marketplace listing needs (Feature 10, spec FR-002 and FR-007). */
describe('listing information', () => {
  const listing = (): Record<string, unknown> =>
    JSON.parse(readFileSync(manifestPath, 'utf8')) as Record<string, unknown>;
  const repository = 'https://github.com/huzaifa7/OutboundLens';

  it('marks the release as a Preview', () => {
    expect(listing()['preview']).toBe(true);
  });

  it('has the fields the listing shows', () => {
    const m = listing();
    for (const field of ['name', 'displayName', 'publisher', 'description', 'version', 'license'])
      expect(m[field], field).toEqual(expect.any(String));
    expect(m['keywords']).toEqual(expect.arrayContaining(['dependencies', '.NET']));
    expect(m['categories']).toEqual(['Visualization']);
    expect(m['icon']).toBe('media/icon.png');
    expect(m['galleryBanner']).toMatchObject({ color: expect.any(String) as string });
    expect(m['bugs']).toEqual({ url: `${repository}/issues` });
    expect(m['homepage']).toBe(`${repository}#readme`);
  });

  it('cannot be published to npm, and keeps its publisher', () => {
    expect(listing()['private']).toBe(true);
    expect(listing()['publisher']).toBe('outboundlens');
  });
});
