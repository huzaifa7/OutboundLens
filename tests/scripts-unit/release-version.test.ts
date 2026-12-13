import { describe, expect, it } from 'vitest';
import { checkVersion, type VersionSources } from '../../scripts/release-check.ts';

/** One version everywhere (Feature 10, spec FR-004, FR-007, SC-009). */

const good: VersionSources = {
  extension: { version: '0.1.0', preview: true },
  root: '0.1.0',
  changelog: '# Changelog\n\n## [0.1.0] - 2026-12-13\n\nAn early release.\n',
  checklist: '# Release checklist\n\nVersion: 0.1.0\n',
  knownIssues: '# Known issues\n\nVersion: 0.1.0\n',
  listing: '# OutboundLens\n\nVersion 0.1.0, an early release.\n',
  packaged: { version: '0.1.0', preview: true },
  manifest: '0.1.0',
};

describe('checkVersion', () => {
  it('accepts a version that is the same everywhere', () => {
    expect(checkVersion(good)).toEqual([]);
  });

  it('works before the later documents, package and manifest exist', () => {
    const { extension, root, changelog, checklist } = good;
    const early = { extension, root, changelog, checklist };
    expect(checkVersion(early)).toEqual([]);
  });

  it.each<[string, Partial<VersionSources>]>([
    ['package.json', { root: '0.2.0' }],
    ['CHANGELOG.md', { changelog: '## [0.2.0] - 2026-12-13\n' }],
    ['release-checklist.md', { checklist: 'Version: 0.2.0\n' }],
    ['known-issues.md', { knownIssues: 'Version: 0.2.0\n' }],
    ['README.md', { listing: 'Version 0.2.0\n' }],
    ['package in artifacts', { packaged: { version: '0.2.0', preview: true } }],
    ['manifest', { manifest: '0.2.0' }],
  ])('names %s and both values when it differs', (file, change) => {
    const [problem] = checkVersion({ ...good, ...change });
    expect(problem).toContain(file);
    expect(problem).toContain('0.2.0');
    expect(problem).toContain('0.1.0');
  });

  it('reports a file that states no version', () => {
    expect(checkVersion({ ...good, checklist: '# Release checklist\n' })[0]).toContain(
      'release-checklist.md',
    );
  });

  it.each([
    [{ version: '1.0.0', preview: true }, '1.0'],
    [{ version: '0.1.0', preview: false }, 'preview'],
    [{ version: '0.1.0' }, 'preview'],
  ])('refuses %o while releases are previews', (extension, word) => {
    const version = extension.version;
    const problems = checkVersion({
      ...good,
      extension,
      root: version,
      changelog: `## [${version}] - 2026-12-13\n`,
      checklist: `Version: ${version}\n`,
      knownIssues: `Version: ${version}\n`,
      listing: `Version ${version}\n`,
      packaged: extension,
      manifest: version,
    });
    expect(problems.join()).toContain(word);
  });
});
