import { describe, expect, it } from 'vitest';
import { organise, type Results } from '../../src/webview/src/results/organise.ts';
import { application, attribution, dependency, setting, source } from './view-fixtures.ts';

const results = (over: Partial<Results> = {}): Results => ({
  applications: [],
  dependencies: [],
  attributions: [],
  unassigned: [],
  findings: [],
  sourceFindings: [],
  ...over,
});

const at = (id: string, filePath: string, line: number, workspaceFolder = 0) =>
  source({ id, workspaceFolder, location: { filePath, line, column: 1 } });

const ids = (items: { evidence: { finding: { id: string } }[] }[]): string[][] =>
  items.map((item) => item.evidence.map((e) => e.finding.id));

describe('organising results', () => {
  it('gives each application its dependencies, each with its evidence', () => {
    const other = application({ id: 'b'.repeat(32), name: 'Shop.Jobs' });

    const { applications, notYetOrganised } = organise(
      results({
        applications: [application(), other],
        findings: [setting({ id: 'c1' })],
        sourceFindings: [source({ id: 's1' }), source({ id: 's2' })],
        dependencies: [dependency('x'), dependency('y')],
        attributions: [
          attribution('x', ['c1']),
          attribution('y', ['s1']),
          attribution('y', ['s2'], { applicationId: other.id }),
        ],
      }),
    );

    expect(applications.map((a) => [a.application.name, ids(a.dependencies)])).toEqual([
      ['Shop.Api', [['c1'], ['s1']]],
      ['Shop.Jobs', [['s2']]],
    ]);
    expect(applications[0]?.dependencies.map((d) => d.first.origin)).toEqual([
      'configuration',
      'source',
    ]);
    expect(notYetOrganised).toEqual([]);
  });

  it('keeps an application that has no dependency', () => {
    const { applications } = organise(results({ applications: [application()] }));

    expect(applications).toMatchObject([{ dependencies: [] }]);
  });

  it('merges the records of one dependency, naming the libraries it comes through', () => {
    const { applications } = organise(
      results({
        applications: [application()],
        sourceFindings: [source({ id: 's1' }), source({ id: 's2' }), source({ id: 's3' })],
        dependencies: [dependency('x')],
        attributions: [
          attribution('x', ['s1']),
          attribution('x', ['s2'], { via: 'library', library: 'Shop.Clients' }),
          attribution('x', ['s3'], { via: 'library', library: 'Shop.Clients' }),
        ],
      }),
    );

    expect(applications[0]?.dependencies).toHaveLength(1);
    expect(applications[0]?.dependencies[0]?.libraries).toEqual(['Shop.Clients']);
    expect(ids(applications[0]?.dependencies ?? [])).toEqual([['s1', 's2', 's3']]);
  });

  it('orders dependencies as the analyzer sent them, not as the records arrived', () => {
    const { applications } = organise(
      results({
        applications: [application()],
        sourceFindings: [source({ id: 's1' }), source({ id: 's2' })],
        dependencies: [dependency('x'), dependency('y')],
        attributions: [attribution('y', ['s2']), attribution('x', ['s1'])],
      }),
    );

    expect(ids(applications[0]?.dependencies ?? [])).toEqual([['s1'], ['s2']]);
  });

  it('takes what a dependency shows from its first finding, wherever that is shown', () => {
    const other = application({ id: 'b'.repeat(32) });

    const { applications } = organise(
      results({
        applications: [application(), other],
        sourceFindings: [
          source({ id: 's1', label: 'first' }),
          source({ id: 's2', label: 'second' }),
        ],
        dependencies: [dependency('x')],
        attributions: [
          attribution('x', ['s2']),
          attribution('x', ['s1'], { applicationId: other.id }),
        ],
      }),
    );

    expect(applications.map((a) => a.dependencies[0]?.first.finding.label)).toEqual([
      'first',
      'first',
    ]);
  });

  it('orders evidence by folder, path, line and column, however it arrived', () => {
    const found = [
      at('d', 'a.cs', 1, 1),
      at('c', 'B.cs', 10),
      at('b', 'A.cs', 20),
      at('a', 'A.cs', 3),
    ];

    const { applications } = organise(
      results({
        applications: [application()],
        sourceFindings: found,
        dependencies: [dependency('x')],
        attributions: [attribution('x', ['d', 'c', 'b', 'a'])],
      }),
    );

    expect(ids(applications[0]?.dependencies ?? [])).toEqual([['a', 'b', 'c', 'd']]);
  });

  it('separates shared from unattributed, keeping each reason and project once', () => {
    const tool = {
      dependencyId: 'y',
      status: 'unattributed' as const,
      reason: 'tooling_project' as const,
      project: 'Shop.Tool',
    };

    const { shared, unattributed } = organise(
      results({
        sourceFindings: ['s1', 's2', 's3', 's4'].map((id) => source({ id })),
        dependencies: [dependency('x'), dependency('y')],
        unassigned: [
          {
            dependencyId: 'x',
            status: 'shared',
            reason: 'library_shared',
            project: 'Shop.Clients',
            findingIds: ['s1'],
          },
          { ...tool, findingIds: ['s2'] },
          { ...tool, findingIds: ['s3'] },
          {
            dependencyId: 'y',
            status: 'unattributed',
            reason: 'no_owning_project',
            findingIds: ['s4'],
          },
        ],
      }),
    );

    expect(ids(shared)).toEqual([['s1']]);
    expect(ids(unattributed)).toEqual([['s2', 's3', 's4']]);
    expect(unattributed[0]?.reasons).toEqual([
      { reason: 'tooling_project', project: 'Shop.Tool' },
      { reason: 'no_owning_project' },
    ]);
  });

  it('leaves findings with no record not yet organised, each by itself', () => {
    const { notYetOrganised } = organise(
      results({
        applications: [application()],
        findings: [setting({ id: 'c1' })],
        sourceFindings: [source({ id: 's1' }), source({ id: 's2' })],
        dependencies: [dependency('x')],
        attributions: [attribution('x', ['s1'])],
      }),
    );

    expect(ids(notYetOrganised)).toEqual([['c1'], ['s2']]);
  });
});

describe('evidence matched by setting name', () => {
  const read = source({ id: 's1', label: 'Orders:Url' });
  const declared = setting({ id: 'c1', label: 'orders.invalid' });

  it('is marked, and never gives a dependency its label', () => {
    const { applications } = organise(
      results({
        applications: [application()],
        findings: [declared],
        sourceFindings: [read],
        dependencies: [dependency('x')],
        attributions: [
          attribution('x', ['s1'], { matchedBySettingName: true }),
          attribution('x', ['c1']),
        ],
      }),
    );

    const [item] = applications[0]?.dependencies ?? [];
    expect(item?.first.finding.id).toBe('c1');
    expect(item?.evidence.map((e) => [e.finding.id, e.matched])).toEqual([
      ['s1', true],
      ['c1', false],
    ]);
  });

  it('puts one reference on every dependency it matches, marked on each', () => {
    const { applications, notYetOrganised } = organise(
      results({
        applications: [application()],
        findings: [setting({ id: 'c1' }), setting({ id: 'c2' })],
        sourceFindings: [read],
        dependencies: [dependency('x'), dependency('y')],
        attributions: [
          attribution('x', ['c1']),
          attribution('y', ['c2']),
          attribution('x', ['s1'], { matchedBySettingName: true }),
          attribution('y', ['s1'], { matchedBySettingName: true }),
        ],
      }),
    );

    expect(
      applications[0]?.dependencies.map((d) => d.evidence.filter((e) => e.matched)),
    ).toMatchObject([[{ finding: { id: 's1' } }], [{ finding: { id: 's1' } }]]);
    expect(notYetOrganised).toEqual([]);
  });
});
