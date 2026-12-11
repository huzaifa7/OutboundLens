import { describe, expect, it } from 'vitest';
import type { Attribution, ScanResultsPayload, Unassigned } from '@outboundlens/contracts';
import { describeGraph } from '../../src/webview/src/graph/describe.ts';
import { organise, type Results } from '../../src/webview/src/results/organise.ts';
import attributionScan from './recorded/attribution.json';
import classificationScan from './recorded/classification.json';
import { application, attribution, dependency, setting, source } from './view-fixtures.ts';

const API = application();
const WORKER = application({
  id: 'b'.repeat(32),
  name: 'Shop.Worker',
  kind: 'worker',
  rule: 'app.worker_sdk',
  projectPath: 'src/Shop.Worker/Shop.Worker.csproj',
});
const DB = 'd'.repeat(32);
const WEB = 'e'.repeat(32);

const results = (over: Partial<Results> = {}): Results => ({
  applications: [API],
  dependencies: [dependency(DB, { category: 'database', product: 'sql-server' })],
  attributions: [attribution(DB, [setting().id])],
  unassigned: [],
  findings: [setting()],
  sourceFindings: [],
  ...over,
});

const unassigned = (over: Partial<Unassigned> = {}): Unassigned => ({
  dependencyId: DB,
  status: 'unattributed',
  reason: 'no_owning_project',
  findingIds: [setting().id],
  ...over,
});

describe('graph description', () => {
  it('has a node for each application and each dependency, and a line between them', () => {
    const graph = describeGraph(results({ applications: [API, WORKER] }));

    expect(graph.applications).toEqual([
      { id: API.id, name: 'Shop.Api', kinds: 'Web application or API' },
      { id: WORKER.id, name: 'Shop.Worker', kinds: 'Worker service' },
    ]);
    expect(graph.dependencies).toEqual([
      {
        id: DB,
        name: setting().label,
        category: 'database',
        product: 'sql-server',
        status: 'confirmed',
        reasons: [],
      },
    ]);
    expect(graph.lines).toEqual([{ applicationId: API.id, dependencyId: DB, indirect: false }]);
  });

  it('draws one line for a pair however many records say so', () => {
    const graph = describeGraph(
      results({
        sourceFindings: [source()],
        attributions: [
          attribution(DB, [setting().id]),
          attribution(DB, [source().id], { via: 'library', library: 'Shop.Data' }),
          attribution(DB, [source().id], { matchedBySettingName: true }),
        ],
      }),
    );

    expect(graph.lines).toEqual([{ applicationId: API.id, dependencyId: DB, indirect: false }]);
  });

  it.each([
    ['own', false, false],
    ['included', false, false],
    ['library', false, true],
    ['own', true, true],
    ['included', true, true],
    ['library', true, true],
  ] as const)('via %s, matched by name %s: indirect is %s', (via, matched, indirect) => {
    const record: Attribution = attribution(DB, [source().id], {
      via,
      ...(via === 'library' && { library: 'Shop.Data' }),
      ...(matched && { matchedBySettingName: true }),
    });
    const graph = describeGraph(
      results({
        applications: [API, WORKER],
        sourceFindings: [source()],
        attributions: [
          // The declaration is the other application's, so this pair has only the record under test.
          attribution(DB, [setting().id], { applicationId: WORKER.id }),
          record,
        ],
      }),
    );

    expect(graph.lines.find((line) => line.applicationId === API.id)?.indirect).toBe(indirect);
  });

  it('draws no line for a dependency that no application has', () => {
    const graph = describeGraph(results({ attributions: [], unassigned: [unassigned()] }));

    expect(graph.lines).toEqual([]);
    expect(graph.dependencies).toMatchObject([
      { id: DB, unowned: 'unattributed', reasons: [{ reason: 'no_owning_project' }] },
    ]);
  });

  it('calls it shared when any record says shared', () => {
    const graph = describeGraph(
      results({
        attributions: [],
        findings: [setting(), setting({ id: '2'.repeat(32) })],
        unassigned: [
          unassigned(),
          unassigned({
            status: 'shared',
            reason: 'library_shared',
            project: 'Shop.Data',
            findingIds: ['2'.repeat(32)],
          }),
        ],
      }),
    );

    expect(graph.dependencies[0]?.unowned).toBe('shared');
    expect(graph.dependencies[0]?.reasons).toHaveLength(2);
  });

  it('does not call a dependency unowned when any application has it', () => {
    const graph = describeGraph(
      results({
        findings: [setting(), setting({ id: '2'.repeat(32) })],
        unassigned: [unassigned({ findingIds: ['2'.repeat(32)] })],
      }),
    );

    expect(graph.dependencies[0]?.unowned).toBeUndefined();
    expect(graph.dependencies[0]?.reasons).toEqual([]);
  });

  it('ignores records that name an application or dependency that is not there', () => {
    const graph = describeGraph(
      results({
        attributions: [
          attribution(DB, [setting().id], { applicationId: 'f'.repeat(32) }),
          attribution(WEB, [setting().id]),
        ],
        unassigned: [unassigned()],
      }),
    );

    expect(graph.applications.map((a) => a.id)).toEqual([API.id]);
    expect(graph.dependencies.map((d) => d.id)).toEqual([DB]);
    expect(graph.lines).toEqual([]);
  });

  it('leaves out a dependency with no evidence', () => {
    const graph = describeGraph(results({ dependencies: [dependency(DB), dependency(WEB)] }));

    expect(graph.dependencies.map((d) => d.id)).toEqual([DB]);
  });

  it('names each dependency as the list does', () => {
    const input = results({ sourceFindings: [source()] });
    input.attributions = [attribution(DB, [source().id, setting().id])];

    const listed = organise(input).applications[0]?.dependencies[0]?.first.finding.label;

    expect(describeGraph(input).dependencies[0]?.name).toBe(listed);
  });

  it('adds a project path only to applications that share a name', () => {
    const twin = application({ id: 'c'.repeat(32), projectPath: 'old/Shop.Api/Shop.Api.csproj' });

    const graph = describeGraph(results({ applications: [API, twin, WORKER] }));

    expect(graph.applications.map((a) => a.detail)).toEqual([
      API.projectPath,
      twin.projectPath,
      undefined,
    ]);
  });

  it('adds where it was found only to dependencies that otherwise look the same', () => {
    const second = setting({
      id: '2'.repeat(32),
      location: { filePath: 'src/Worker/appsettings.json', line: 4, column: 1 },
    });
    const graph = describeGraph(
      results({
        dependencies: [dependency(DB), dependency(WEB), dependency('9'.repeat(32))],
        findings: [setting(), second, setting({ id: '3'.repeat(32), label: 'other.invalid' })],
        attributions: [
          attribution(DB, [setting().id]),
          attribution(WEB, [second.id]),
          attribution('9'.repeat(32), ['3'.repeat(32)]),
        ],
      }),
    );

    expect(graph.dependencies.map((d) => d.detail)).toEqual([
      'src/Api/appsettings.json:7',
      'src/Worker/appsettings.json:4',
      undefined,
    ]);
  });

  it('lists the categories present in a fixed order', () => {
    const graph = describeGraph(
      results({
        dependencies: [
          dependency(DB, { category: 'other' }),
          dependency(WEB, { category: 'http-api' }),
        ],
        sourceFindings: [source()],
        attributions: [attribution(DB, [setting().id]), attribution(WEB, [source().id])],
      }),
    );

    expect(graph.categories).toEqual(['http-api', 'other']);
  });

  it('does not change the results', () => {
    const input = results({ unassigned: [unassigned()] });
    const before = structuredClone(input);

    describeGraph(input);

    expect(input).toEqual(before);
  });

  it.each([
    ['classification', classificationScan],
    ['attribution', attributionScan],
  ])('shows everything a scan of the %s fixture found, and nothing else', (_, recorded) => {
    const scan = recorded as unknown as ScanResultsPayload;
    const graph = describeGraph(scan);
    const sorted = (values: string[]): string[] => [...new Set(values)].sort();

    expect(sorted(graph.applications.map((a) => a.id))).toEqual(
      sorted(scan.applications.map((a) => a.id)),
    );
    expect(graph.applications).toHaveLength(scan.applications.length);
    expect(sorted(graph.dependencies.map((d) => d.id))).toEqual(
      sorted(scan.dependencies.map((d) => d.id)),
    );
    expect(graph.dependencies).toHaveLength(scan.dependencies.length);
    const pairs = sorted(scan.attributions.map((a) => `${a.applicationId} ${a.dependencyId}`));
    expect(graph.lines.map((l) => `${l.applicationId} ${l.dependencyId}`).sort()).toEqual(pairs);
  });
});
