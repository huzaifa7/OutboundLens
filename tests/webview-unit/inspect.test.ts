import { describe, expect, it } from 'vitest';
import type { Diagnostic, ScanResultsPayload } from '@outboundlens/contracts';
import { describeGraph } from '../../src/webview/src/graph/describe.ts';
import { inspect, type Inspection } from '../../src/webview/src/graph/inspect.ts';
import attributionScan from './recorded/attribution.json';
import classificationScan from './recorded/classification.json';
import { application, attribution, dependency, setting, source } from './view-fixtures.ts';

const DEP = '1'.repeat(32);
const SECOND = application({ id: 'b'.repeat(32), name: 'Shop.Worker' });
const id = (digit: string): string => digit.repeat(32);

const results = (over: Partial<ScanResultsPayload> = {}): ScanResultsPayload => ({
  reset: true,
  applications: [application()],
  reviewProjects: [],
  dependencies: [dependency(DEP)],
  attributions: [],
  unassigned: [],
  findings: [],
  sourceFindings: [],
  diagnostics: [],
  folderNames: ['shop'],
  ...over,
});

/** One application with one dependency made of these findings. */
const withFindings = (
  findings: ScanResultsPayload['findings'],
  sourceFindings: ScanResultsPayload['sourceFindings'] = [],
  over: Partial<ScanResultsPayload> = {},
): ScanResultsPayload =>
  results({
    findings,
    sourceFindings,
    attributions: [
      attribution(
        DEP,
        [...findings, ...sourceFindings].map((f) => f.id),
      ),
    ],
    ...over,
  });

const inspected = (scan: ScanResultsPayload, dependencyId = DEP): Inspection => {
  const inspection = inspect(scan, dependencyId);
  if (!inspection) throw new Error('no inspection');
  return inspection;
};

const items = (inspection: Inspection) =>
  [...inspection.owners, ...inspection.unowned].flatMap((group) => group.evidence);

describe('what the inspector says a dependency is', () => {
  it('names it as the graph does, with its category, product, status and masked address', () => {
    const scan = withFindings([setting({ id: id('2') })], [], {
      dependencies: [dependency(DEP, { category: 'database', product: 'sql-server' })],
    });

    expect(inspected(scan)).toMatchObject({
      id: DEP,
      name: describeGraph(scan).dependencies[0]?.name,
      category: 'database',
      product: 'sql-server',
      status: 'confirmed',
      address: 'Server=orders-db.invalid;Database=Orders;Password=***',
      refersTo: [],
    });
  });

  it('has no address when the scan has none', () => {
    const scan = withFindings([setting({ id: id('2'), maskedValue: '' })]);

    expect(inspected(scan)).not.toHaveProperty('address');
  });

  it('says what an unresolved dependency refers to, and never a value', () => {
    const scan = withFindings(
      [
        setting({
          id: id('2'),
          status: 'unresolved',
          maskedValue: '',
          references: [{ type: 'environment_variable', name: 'ORDERS_URL' }],
        }),
      ],
      [
        source({
          id: id('3'),
          status: 'unresolved',
          maskedValue: '',
          reference: { type: 'configuration_key', name: 'Orders:Url' },
        }),
        source({
          id: id('4'),
          status: 'unresolved',
          maskedValue: '',
          reference: { type: 'expression' },
        }),
        source({
          id: id('5'),
          status: 'unresolved',
          maskedValue: '',
          reference: { type: 'environment_variable' },
        }),
      ],
      { dependencies: [dependency(DEP, { status: 'unresolved' })] },
    );

    expect([...inspected(scan).refersTo].sort()).toEqual([
      'a value set elsewhere in the code',
      'configuration key Orders:Url',
      'environment variable',
      'environment variable ORDERS_URL',
    ]);
  });

  it('is nothing for a dependency the results do not have', () => {
    expect(inspect(results(), id('9'))).toBeUndefined();
  });

  it('does not change the results it reads', () => {
    const scan = withFindings([setting({ id: id('2') })], [source({ id: id('3') })]);
    const before = structuredClone(scan);

    inspect(scan, DEP);

    expect(scan).toEqual(before);
  });
});

describe('the evidence the inspector lists', () => {
  it.each([
    ['attribution', attributionScan],
    ['classification', classificationScan],
  ])('is everything the %s fixture has for each dependency, and nothing else', (_, recorded) => {
    const scan = recorded as unknown as ScanResultsPayload;
    for (const { id: dependencyId } of describeGraph(scan).dependencies) {
      const expected = new Set(
        [...scan.attributions, ...scan.unassigned]
          .filter((record) => record.dependencyId === dependencyId)
          .flatMap((record) => record.findingIds),
      );
      const inspection = inspected(scan, dependencyId);

      expect(new Set(items(inspection).map((item) => item.findingId))).toEqual(expected);
      expect(inspection.evidenceCount).toBe(expected.size);
    }
  });

  it('describes a configuration entry', () => {
    const scan = withFindings([
      setting({
        id: id('2'),
        environmentVariant: 'Development',
        isLocal: true,
        isGitIgnored: true,
        references: [{ type: 'secret_store', name: 'OrdersSecret' }],
      }),
    ]);

    expect(items(inspected(scan))).toEqual([
      expect.objectContaining({
        findingId: id('2'),
        workspaceFolder: 0,
        origin: 'configuration',
        filePath: 'src/Api/appsettings.json',
        line: 7,
        column: 3,
        status: 'confirmed',
        local: true,
        gitIgnored: true,
        keyPath: 'ConnectionStrings:OrdersDb',
        environment: 'Development',
        refersTo: ['secret store OrdersSecret'],
      }),
    ]);
  });

  it('gives a value only where it differs from the address', () => {
    const scan = withFindings([
      setting({ id: id('2') }),
      setting({
        id: id('3'),
        maskedValue: 'Server=orders-db.invalid;Database=Audit',
        location: { filePath: 'src/Api/appsettings.json', line: 9, column: 3 },
      }),
    ]);

    expect(items(inspected(scan)).map((item) => item.value)).toEqual([
      undefined,
      'Server=orders-db.invalid;Database=Audit',
    ]);
  });

  it('has no line or column where the scan gave none', () => {
    const scan = withFindings([setting({ id: id('2'), location: { filePath: 'a.json' } })]);
    const [item] = items(inspected(scan));

    expect(item).not.toHaveProperty('line');
    expect(item).not.toHaveProperty('column');
  });

  it('describes a code reference and where its value is declared', () => {
    const declaredAt = { filePath: 'src/Api/Urls.cs', line: 3, column: 9 };
    const scan = withFindings([], [source({ id: id('2'), declaredAt })]);

    expect(items(inspected(scan))).toEqual([
      expect.objectContaining({
        origin: 'source',
        filePath: 'src/Api/Orders.cs',
        line: 12,
        column: 5,
        className: 'OrdersClient',
        methodName: 'Configure',
        api: 'HttpClient.BaseAddress',
        declaredAt,
      }),
    ]);
  });

  it.each([
    ['both', 'OrdersClient', 'Configure'],
    ['the class only', 'OrdersClient', undefined],
    ['the method only', undefined, 'Warm'],
    ['neither', undefined, undefined],
  ])('gives %s where that is what the scan established', (_, containingType, containingMember) => {
    const finding = source({ id: id('2') });
    delete finding.containingType;
    delete finding.containingMember;
    const scan = withFindings(
      [],
      [
        {
          ...finding,
          ...(containingType && { containingType }),
          ...(containingMember && { containingMember }),
        },
      ],
    );
    const [item] = items(inspected(scan));

    expect([item?.className, item?.methodName]).toEqual([containingType, containingMember]);
  });

  it('is in order of folder, file, line and column', () => {
    const at = (
      digit: string,
      workspaceFolder: number,
      filePath: string,
      line: number,
      column = 1,
    ) => source({ id: id(digit), workspaceFolder, location: { filePath, line, column } });
    const scan = withFindings(
      [],
      [
        at('2', 1, 'a.cs', 1),
        at('3', 0, 'b.cs', 1),
        at('4', 0, 'a.cs', 9),
        at('5', 0, 'a.cs', 2, 8),
        at('6', 0, 'a.cs', 2, 3),
      ],
      { folderNames: ['one', 'two'] },
    );

    expect(items(inspected(scan)).map((item) => item.findingId[0])).toEqual([
      '6',
      '5',
      '4',
      '3',
      '2',
    ]);
  });

  it('names the folder only when there are several', () => {
    const one = withFindings([setting({ id: id('2') })]);
    const two = { ...one, folderNames: ['shop', 'billing'] };

    expect(items(inspected(one))[0]).not.toHaveProperty('folderName');
    expect(items(inspected(two))[0]?.folderName).toBe('shop');
  });
});

describe('who has it', () => {
  it('lists applications in the order the results have them, each with its evidence', () => {
    const scan = results({
      applications: [application(), SECOND],
      findings: [setting({ id: id('2') }), setting({ id: id('3') })],
      attributions: [
        attribution(DEP, [id('3')], { applicationId: SECOND.id }),
        attribution(DEP, [id('2')]),
      ],
    });

    expect(
      inspected(scan).owners.map((owner) => [
        owner.applicationId,
        owner.name,
        owner.evidence.map((item) => item.findingId),
      ]),
    ).toEqual([
      [application().id, 'Shop.Api', [id('2')]],
      [SECOND.id, 'Shop.Worker', [id('3')]],
    ]);
  });

  it('counts evidence once however many applications it is listed under', () => {
    const scan = results({
      applications: [application(), SECOND],
      findings: [setting({ id: id('2') })],
      attributions: [
        attribution(DEP, [id('2')]),
        attribution(DEP, [id('2')], { applicationId: SECOND.id }),
      ],
    });
    const inspection = inspected(scan);

    expect(items(inspection)).toHaveLength(2);
    expect(inspection.evidenceCount).toBe(1);
  });

  it('keeps apart evidence that belongs to no application, shared before unattributed', () => {
    const scan = results({
      findings: [setting({ id: id('2') }), setting({ id: id('3') }), setting({ id: id('4') })],
      attributions: [attribution(DEP, [id('2')])],
      unassigned: [
        {
          dependencyId: DEP,
          status: 'unattributed',
          reason: 'no_owning_project',
          findingIds: [id('3')],
        },
        { dependencyId: DEP, status: 'shared', reason: 'library_shared', findingIds: [id('4')] },
      ],
    });
    const inspection = inspected(scan);

    expect(inspection.unowned.map((group) => group.status)).toEqual(['shared', 'unattributed']);
    expect(inspection.unowned.map((group) => group.evidence[0]?.findingId)).toEqual([
      id('4'),
      id('3'),
    ]);
    expect(inspection.evidenceCount).toBe(3);
  });
});

describe('saying that the list may be incomplete', () => {
  const diagnostic = (code: string): Diagnostic => ({
    code,
    severity: 'warning',
    message: 'A limit was reached.',
    source: 'analyzer',
  });
  const incomplete = (diagnostics: Diagnostic[]): boolean =>
    inspected(withFindings([setting({ id: id('2') })], [], { diagnostics })).incomplete;

  it.each(['scan.result_limit_reached', 'scan.file_too_large'])('is said after %s', (code) => {
    expect(incomplete([diagnostic(code)])).toBe(true);
  });

  it('is not said otherwise', () => {
    expect(incomplete([])).toBe(false);
    expect(incomplete([diagnostic('scan.attribution_limit_reached')])).toBe(false);
  });
});
