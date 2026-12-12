import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
  describeComponents,
  namesInLegalFile,
  namesInSources,
  packageNameOf,
  shippedNames,
  table,
} from '../../scripts/third-party.ts';

const LEGAL = `Bundled license information:

react/cjs/react.production.js:
  /**
   * @license React
   */

@xyflow/react/dist/esm/index.js:
  /** @license MIT */

react-dom/cjs/react-dom.production.js:
  /** @license React */
`;

const SOURCES = [
  '../../../../node_modules/react/index.js',
  '../../../../node_modules/@xyflow/system/dist/esm/index.js',
  '../../../../node_modules/zustand/esm/index.mjs',
  '../../../../node_modules/.pnpm/a@1/node_modules/classcat/index.js',
  '../../../webview/src/App.tsx',
];

let temp: string | undefined;
afterEach(() => {
  if (temp !== undefined) rmSync(temp, { recursive: true, force: true });
  temp = undefined;
});

function modulesWith(packages: Record<string, object>): string {
  temp = mkdtempSync(path.join(tmpdir(), 'outboundlens-third-party-'));
  for (const [name, json] of Object.entries(packages)) {
    mkdirSync(path.join(temp, name), { recursive: true });
    writeFileSync(path.join(temp, name, 'package.json'), JSON.stringify(json));
  }
  return temp;
}

describe('which package a path belongs to', () => {
  it('takes the package after the last node_modules, scoped or not', () => {
    expect(packageNameOf('../../node_modules/react/cjs/react.js')).toBe('react');
    expect(packageNameOf('node_modules/@xyflow/react/dist/index.js')).toBe('@xyflow/react');
    expect(packageNameOf('a/node_modules/.pnpm/x/node_modules/classcat/i.js')).toBe('classcat');
    expect(packageNameOf('..\\..\\node_modules\\zustand\\index.js')).toBe('zustand');
    expect(packageNameOf('')).toBeUndefined();
  });
});

describe('the names a build ships', () => {
  it('reads the legal file and ignores comment lines', () => {
    expect(namesInLegalFile(LEGAL)).toEqual(['react', '@xyflow/react', 'react-dom']);
  });

  it('reads the source map and skips our own sources', () => {
    expect(namesInSources(SOURCES)).toEqual(['react', '@xyflow/system', 'zustand', 'classcat']);
  });

  it('joins both, once each and sorted', () => {
    expect(shippedNames(LEGAL, SOURCES)).toEqual([
      '@xyflow/react',
      '@xyflow/system',
      'classcat',
      'react',
      'react-dom',
      'zustand',
    ]);
  });
});

describe('describing the components', () => {
  it('reads version and licence from each package file', () => {
    const dir = modulesWith({
      react: { version: '19.1.0', license: 'MIT' },
      old: { version: '1.0.0', licenses: [{ type: 'MIT' }, { type: 'Apache-2.0' }] },
    });
    expect(describeComponents(['react', 'old'], dir)).toEqual([
      { name: 'react', version: '19.1.0', licence: 'MIT' },
      { name: 'old', version: '1.0.0', licence: 'MIT OR Apache-2.0' },
    ]);
  });

  it('marks a component it cannot read, so the check can fail on it', () => {
    const dir = modulesWith({ nolicence: { version: '1.0.0' } });
    expect(describeComponents(['nolicence', 'absent'], dir)).toEqual([
      { name: 'nolicence', version: '1.0.0', licence: '?' },
      { name: 'absent', version: '?', licence: '?' },
    ]);
  });

  it('prints a table', () => {
    expect(table([{ name: 'react', version: '19.1.0', licence: 'MIT' }])).toBe(
      '| component | version | licence |\n| --- | --- | --- |\n| react | 19.1.0 | MIT |',
    );
  });
});
