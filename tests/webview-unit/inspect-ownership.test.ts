import { describe, expect, it } from 'vitest';
import type { Attribution, ScanResultsPayload, Unassigned } from '@outboundlens/contracts';
import { inspect, type Inspection } from '../../src/webview/src/graph/inspect.ts';
import { application, attribution, dependency, setting, source } from './view-fixtures.ts';

const DEP = '1'.repeat(32);
const SECOND = application({ id: 'b'.repeat(32), name: 'Shop.Worker' });
const id = (digit: string): string => digit.repeat(32);

/** Findings 2 to 5, each a line further down one file. */
const reading = (digit: string, name = 'Orders:Url') =>
  source({
    id: id(digit),
    location: { filePath: 'src/Api/Orders.cs', line: Number(digit), column: 1 },
    reference: { type: 'configuration_key', name },
  });

const inspected = (over: Partial<ScanResultsPayload>): Inspection => {
  const inspection = inspect(
    {
      reset: true,
      applications: [application()],
      reviewProjects: [],
      dependencies: [dependency(DEP)],
      attributions: [],
      unassigned: [],
      findings: [setting({ id: id('9') })],
      sourceFindings: ['2', '3', '4', '5'].map((digit) => reading(digit)),
      diagnostics: [],
      folderNames: ['shop'],
      ...over,
    },
    DEP,
  );
  if (!inspection) throw new Error('no inspection');
  return inspection;
};

type Way = 'own' | 'included' | 'library' | 'setting-name';

/** A record that reaches the application in this way. */
const record = (way: Way, digit: string, over: Partial<Attribution> = {}): Attribution =>
  attribution(DEP, [id(digit)], {
    ...(way === 'library' && { via: 'library', library: 'Shop.Billing' }),
    ...(way === 'included' && { via: 'included' }),
    ...(way === 'setting-name' && { matchedBySettingName: true }),
    ...over,
  });

/** The setting that declares the dependency, without which no name could be matched to it. */
const DECLARED: Unassigned = {
  dependencyId: DEP,
  status: 'unattributed',
  reason: 'library_configuration',
  findingIds: [id('9')],
};

const owner = (attributions: Attribution[], over: Partial<ScanResultsPayload> = {}) => {
  const [first] = inspected({ attributions, unassigned: [DECLARED], ...over }).owners;
  if (!first) throw new Error('no owner');
  return first;
};

describe('how an application is linked to the dependency', () => {
  it.each<[Attribution['via'], boolean, Way]>([
    ['own', false, 'own'],
    ['included', false, 'included'],
    ['library', false, 'library'],
    ['own', true, 'setting-name'],
    ['included', true, 'setting-name'],
    ['library', true, 'setting-name'],
  ])('via %s, matched by setting name: %s, is %s', (via, matched, link) => {
    const found = owner([
      attribution(DEP, [id('2')], {
        via,
        ...(via === 'library' && { library: 'Shop.Billing' }),
        ...(matched && { matchedBySettingName: true }),
      }),
    ]);

    expect(found.link).toBe(link);
  });

  it.each<[Way[], Way]>([
    [['setting-name', 'library', 'included', 'own'], 'own'],
    [['setting-name', 'library', 'included'], 'included'],
    [['setting-name', 'library'], 'library'],
    [['library', 'setting-name'], 'library'],
  ])('by %s is the most direct: %s', (ways, link) => {
    const found = owner(ways.map((way, index) => record(way, String(index + 2))));

    expect(found.link).toBe(link);
  });
});

describe('what an application reaches it through', () => {
  it('collects the libraries and says which evidence comes through each', () => {
    const found = owner([
      record('own', '2'),
      record('library', '3', { library: 'Shop.Transport' }),
      record('library', '4'),
      record('library', '5'),
    ]);

    expect(found.libraries).toEqual(['Shop.Billing', 'Shop.Transport']);
    expect(found.evidence.map((item) => item.through)).toEqual([
      undefined,
      'Shop.Transport',
      'Shop.Billing',
      'Shop.Billing',
    ]);
    expect(found.evidence[0]).not.toHaveProperty('through');
  });

  it('collects the setting names and says which code is there only because of one', () => {
    const found = owner(
      [record('own', '2'), record('setting-name', '3'), record('setting-name', '4')],
      {
        sourceFindings: [reading('2'), reading('3', 'Orders:Url'), reading('4', 'Audit:Url')],
      },
    );

    expect(found.settings).toEqual(['Audit:Url', 'Orders:Url']);
    expect(found.evidence.map((item) => item.matchedSetting)).toEqual([
      undefined,
      'Orders:Url',
      'Audit:Url',
    ]);
    expect(found.evidence[0]).not.toHaveProperty('matchedSetting');
  });

  it('does not say a reference is there only by name when something else puts it there too', () => {
    const found = owner([record('setting-name', '2'), record('own', '2')]);

    expect(found.evidence[0]).not.toHaveProperty('matchedSetting');
  });

  it('has neither where the evidence is in its own files', () => {
    expect(owner([record('own', '2')])).toMatchObject({ libraries: [], settings: [] });
  });

  it('says it of that application only', () => {
    const { owners } = inspected({
      applications: [application(), SECOND],
      attributions: [record('own', '2'), record('library', '2', { applicationId: SECOND.id })],
    });

    expect(owners.map((o) => [o.link, o.libraries, o.evidence[0]?.through])).toEqual([
      ['own', [], undefined],
      ['library', ['Shop.Billing'], 'Shop.Billing'],
    ]);
  });
});

describe('telling applications apart', () => {
  it('gives the project path of those with the same name, and of no others', () => {
    const twin = application({ id: id('c'), projectPath: 'tools/Api/Shop.Api.csproj' });
    const { owners } = inspected({
      applications: [application(), twin, SECOND],
      attributions: [
        record('own', '2'),
        record('own', '3', { applicationId: twin.id }),
        record('own', '4', { applicationId: SECOND.id }),
      ],
    });

    expect(owners.map((o) => o.detail)).toEqual([
      application().projectPath,
      'tools/Api/Shop.Api.csproj',
      undefined,
    ]);
  });
});

describe('evidence that no application can be shown to have', () => {
  const loose = (
    digit: string,
    status: Unassigned['status'],
    reason: Unassigned['reason'],
    project?: string,
  ): Unassigned => ({
    dependencyId: DEP,
    status,
    reason,
    ...(project !== undefined && { project }),
    findingIds: [id(digit)],
  });

  it('is grouped by status, reason and project, shared before unattributed', () => {
    const { unowned } = inspected({
      unassigned: [
        loose('2', 'unattributed', 'no_owning_project'),
        loose('3', 'shared', 'library_shared', 'Shop.Billing'),
        loose('4', 'shared', 'library_shared', 'Shop.Transport'),
        loose('5', 'shared', 'library_shared', 'Shop.Billing'),
        loose('9', 'unattributed', 'tooling_project'),
      ],
    });

    expect(
      unowned.map((g) => [g.status, g.reason, g.project, g.evidence.map((e) => e.findingId[0])]),
    ).toEqual([
      ['shared', 'library_shared', 'Shop.Billing', ['3', '5']],
      ['shared', 'library_shared', 'Shop.Transport', ['4']],
      ['unattributed', 'no_owning_project', undefined, ['2']],
      ['unattributed', 'tooling_project', undefined, ['9']],
    ]);
    expect(unowned[2]).not.toHaveProperty('project');
  });

  it('is kept apart from the evidence applications have', () => {
    const inspection = inspected({
      attributions: [record('own', '2')],
      unassigned: [loose('3', 'unattributed', 'no_owning_project')],
    });

    expect(inspection.owners.map((o) => o.evidence.map((e) => e.findingId))).toEqual([[id('2')]]);
    expect(inspection.unowned.map((g) => g.evidence.map((e) => e.findingId))).toEqual([[id('3')]]);
  });

  it('is all there is for a dependency with no owner', () => {
    const inspection = inspected({
      unassigned: [loose('2', 'unattributed', 'library_not_referenced', 'Shop.Billing')],
    });

    expect(inspection.owners).toEqual([]);
    expect(inspection.unowned).toHaveLength(1);
  });
});
