import { describe, expect, it } from 'vitest';
import type { SourceFinding } from '@outboundlens/contracts';
import { groupSources } from '../../src/webview/src/results/group-source.ts';

function finding(
  group: string,
  filePath: string,
  line: number,
  over: Partial<SourceFinding> = {},
): SourceFinding {
  return {
    id: `${filePath}:${String(line)}:${String(over.workspaceFolder ?? 0)}`,
    groupKey: group,
    status: 'confirmed',
    category: 'http-api',
    literalType: 'web_address',
    label: `${group}.invalid`,
    maskedValue: `https://${group}.invalid/`,
    patternId: 'http.request',
    api: 'HttpClient.GetAsync',
    location: { filePath, line, column: 1 },
    workspaceFolder: 0,
    isLocal: false,
    isGitIgnored: false,
    ...over,
  };
}

const places = (findings: SourceFinding[]): string[] =>
  findings.map(
    (f) => `${String(f.workspaceFolder)} ${f.location.filePath}:${String(f.location.line)}`,
  );

describe('grouping source references', () => {
  it('keeps every occurrence of a destination in one group', () => {
    const groups = groupSources([
      finding('a', 'One.cs', 1),
      finding('b', 'One.cs', 2),
      finding('a', 'Two.cs', 3),
    ]);

    expect(groups.map((g) => [g.key, g.occurrences.length])).toEqual([
      ['a', 2],
      ['b', 1],
    ]);
  });

  it('takes what it shows from the first occurrence', () => {
    const [group] = groupSources([
      finding('a', 'Two.cs', 1, { label: 'second', maskedValue: 'HTTPS://A.invalid/' }),
      finding('a', 'One.cs', 1, { label: 'first', category: 'storage', status: 'inferred' }),
    ]);

    expect(group).toMatchObject({
      label: 'first',
      category: 'storage',
      status: 'inferred',
      literalType: 'web_address',
      maskedValue: 'https://a.invalid/',
    });
  });

  it('orders occurrences by folder, path, line and column, and groups by their first', () => {
    const groups = groupSources([
      finding('late', 'B.cs', 1),
      finding('early', 'a.cs', 1, { workspaceFolder: 1 }),
      finding('early', 'B.cs', 10),
      finding('early', 'A.cs', 20),
      finding('early', 'A.cs', 3),
    ]);

    expect(groups.map((g) => g.key)).toEqual(['early', 'late']);
    expect(places(groups[0]?.occurrences ?? [])).toEqual([
      '0 A.cs:3',
      '0 A.cs:20',
      '0 B.cs:10',
      '1 a.cs:1',
    ]);
  });

  it('calls a group local or Git-ignored only when every occurrence is', () => {
    const [mixed] = groupSources([
      finding('a', 'One.cs', 1, { isLocal: true, isGitIgnored: true }),
      finding('a', 'Two.cs', 1),
    ]);
    const [all] = groupSources([
      finding('a', 'One.cs', 1, { isLocal: true, isGitIgnored: true }),
      finding('a', 'Two.cs', 1, { isLocal: true, isGitIgnored: true }),
    ]);

    expect(mixed).toMatchObject({ isLocal: false, isGitIgnored: false });
    expect(all).toMatchObject({ isLocal: true, isGitIgnored: true });
  });

  it('gives the same groups however the results arrived', () => {
    const findings = [
      finding('a', 'One.cs', 1),
      finding('b', 'Two.cs', 2),
      finding('a', 'Z.cs', 3),
    ];

    expect(groupSources([...findings].reverse())).toEqual(groupSources(findings));
  });
});
