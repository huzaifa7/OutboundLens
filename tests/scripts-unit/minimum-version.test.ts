import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { asRecord, jobs, readYaml, steps } from './lib/workflows.ts';

const claimed = (): string => {
  const manifest = JSON.parse(readFileSync(join('src', 'extension', 'package.json'), 'utf8')) as {
    engines: { vscode: string };
  };
  return /\d+\.\d+\.\d+/.exec(manifest.engines.vscode)?.[0] ?? '';
};

describe('the minimum VS Code version (Feature 9, FR-025)', () => {
  it('is the one the extension claims to support', () => {
    const workflow = readYaml('.github/workflows/ci.yml');
    const minimum = jobs(workflow)['editor-minimum'] ?? {};
    expect(asRecord(minimum['env'])['OUTBOUNDLENS_VSCODE_VERSION']).toBe(claimed());
  });

  it('is read by the editor test configuration, with stable as the default', () => {
    const config = readFileSync('.vscode-test.mjs', 'utf8');
    expect(config).toContain("process.env.OUTBOUNDLENS_VSCODE_VERSION ?? 'stable'");
  });

  it('runs the integration, navigation and end-to-end suites on Linux and Windows, not the lifecycle suite', () => {
    const workflow = readYaml('.github/workflows/ci.yml');
    const minimum = jobs(workflow)['editor-minimum'] ?? {};
    expect(asRecord(asRecord(minimum['strategy'])['matrix'])['os']).toEqual([
      'ubuntu-latest',
      'windows-latest',
    ]);
    const text = steps(minimum)
      .map((step) => (typeof step['run'] === 'string' ? step['run'] : ''))
      .join('\n');
    for (const label of ['extension-integration', 'extension-navigation', 'extension-e2e']) {
      expect(text, label).toContain(`--label ${label}`);
    }
    expect(text).not.toContain('extension-lifecycle');
    expect(text).toContain('xvfb-run');
  });
});
