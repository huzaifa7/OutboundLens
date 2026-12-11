import { cleanup, within } from '@testing-library/react';
import { afterEach, beforeAll, describe, expect, it } from 'vitest';
import type { Attribution, ScanResultsPayload, Unassigned } from '@outboundlens/contracts';
import { installFlowStubs } from './flow-stubs.ts';
import { evidenceItems, inspector, showInspector, text } from './inspector-fixture.ts';
import { application, attribution, dependency, setting, source } from './view-fixtures.ts';

const DEP = '1'.repeat(32);
const WORKER = application({ id: 'b'.repeat(32), name: 'Shop.Worker' });
const id = (digit: string): string => digit.repeat(32);

const reading = (digit: string) =>
  source({
    id: id(digit),
    location: { filePath: 'src/Api/Orders.cs', line: Number(digit), column: 1 },
    reference: { type: 'configuration_key', name: 'Orders:Url' },
  });

const show = (over: Partial<ScanResultsPayload>) =>
  showInspector(
    {
      applications: [application()],
      dependencies: [dependency(DEP)],
      findings: [setting({ id: id('9') })],
      sourceFindings: [reading('2'), reading('3')],
      ...over,
    },
    DEP,
  );

const mine = (digit: string, over: Partial<Attribution> = {}) =>
  attribution(DEP, [id(digit)], over);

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

/** The sections under their headings: applications, then Shared and Unattributed. */
const groups = (): Element[] => [...inspector().querySelectorAll('.inspector-group')];
const headings = (): string[] =>
  within(inspector())
    .queryAllByRole('heading', { level: 4 })
    .map((h) => h.textContent);
/** The labels beside the status, above the evidence. */
const facts = (): string => text(inspector().querySelector('.inspector-facts') ?? document.body);

describe('who has the dependency', () => {
  beforeAll(installFlowStubs);
  afterEach(cleanup);

  it.each<[Partial<Attribution>, string]>([
    [{}, "In this application's own files"],
    [{ via: 'included' }, "In files this application's project includes from elsewhere"],
    [{ via: 'library', library: 'Shop.Billing' }, 'Only through the library Shop.Billing'],
    [
      { matchedBySettingName: true },
      'Only because code reads a setting with the matching name Orders:Url',
    ],
  ])('says how the application is linked: %j', (way, sentence) => {
    // A name can only be matched where configuration declares the setting.
    const declared = way.matchedBySettingName
      ? [loose('9', 'unattributed', 'no_owning_project')]
      : [];
    show({ attributions: [mine('2', way)], unassigned: declared });

    expect(headings()[0]).toBe('Shop.Api');
    expect(text(groups()[0] as Element)).toContain(sentence);
  });

  it('has a section for each application, with the project path where names are the same', () => {
    const twin = application({ id: id('c'), projectPath: 'tools/Api/Shop.Api.csproj' });
    show({
      applications: [application(), twin],
      attributions: [mine('2'), mine('3', { applicationId: twin.id })],
    });

    expect(headings()).toEqual(['Shop.Api', 'Shop.Api']);
    expect(text(groups()[0] as Element)).toContain(application().projectPath);
    expect(text(groups()[1] as Element)).toContain('tools/Api/Shop.Api.csproj');
  });

  it('marks the evidence that comes through a library, and only that', () => {
    show({ attributions: [mine('2'), mine('3', { via: 'library', library: 'Shop.Billing' })] });

    expect(evidenceItems().map((item) => text(item).includes('Through Shop.Billing'))).toEqual([
      false,
      true,
    ]);
  });

  it('marks code that is there only because of a setting name, and only that', () => {
    show({ attributions: [mine('2'), mine('3', { matchedBySettingName: true })] });

    expect(
      evidenceItems().map((item) => text(item).includes('Matched by setting name: Orders:Url')),
    ).toEqual([false, true]);
  });

  it('does not call it shared or unattributed when an application has it', () => {
    show({
      attributions: [mine('2')],
      unassigned: [loose('3', 'unattributed', 'no_owning_project')],
    });

    expect(headings()).toEqual(['Shop.Api', 'Unattributed']);
    expect(facts()).not.toMatch(/Shared|Unattributed/);
    expect(text(groups()[1] as Element)).toContain('No project contains this file.');
  });
});

describe('a dependency no application can be shown to have', () => {
  beforeAll(installFlowStubs);
  afterEach(cleanup);

  it.each([
    ['shared', 'library_shared', 'Shared'],
    ['unattributed', 'library_configuration', 'Unattributed'],
  ] as const)('is labelled %s at the top, and names no application', (status, reason, label) => {
    show({
      applications: [application(), WORKER],
      unassigned: [loose('2', status, reason)],
    });

    expect(facts()).toContain(label);
    expect(headings()).toEqual([label]);
    expect(text(inspector())).not.toMatch(/Shop\.Api\b|Shop\.Worker/);
  });

  it('is labelled shared when part of it is, as on the graph', () => {
    show({
      unassigned: [
        loose('2', 'unattributed', 'no_owning_project'),
        loose('3', 'shared', 'library_shared', 'Shop.Billing'),
      ],
    });

    expect(facts()).toContain('Shared');
    expect(facts()).not.toContain('Unattributed');
  });

  it('gives each reason in the words the list uses, with the project', () => {
    show({
      unassigned: [
        loose('2', 'shared', 'library_shared', 'Shop.Billing'),
        loose('3', 'shared', 'library_shared', 'Shop.Transport'),
        loose('9', 'unattributed', 'no_owning_project'),
      ],
    });

    expect(headings()).toEqual(['Shared', 'Shared', 'Unattributed']);
    expect(groups().map(text)).toEqual([
      expect.stringContaining(
        'Several projects use its library, but no application references it. Project: Shop.Billing',
      ),
      expect.stringContaining('Project: Shop.Transport'),
      expect.stringContaining('No project contains this file.'),
    ]);
  });
});

describe('how sure the scan is', () => {
  beforeAll(installFlowStubs);
  afterEach(cleanup);

  it.each([
    ['inferred', 'Inferred'],
    ['unresolved', 'Unresolved'],
  ] as const)('labels what is %s, and gives no score', (status, label) => {
    show({
      dependencies: [dependency(DEP, { status })],
      sourceFindings: [
        {
          ...reading('2'),
          status,
          ...(status === 'unresolved' && { maskedValue: '', literalType: 'none' as const }),
        },
      ],
      attributions: [mine('2')],
    });

    expect(facts()).toContain(label);
    expect(text(evidenceItems()[0] as Element)).toContain(label);
    expect(text(inspector())).not.toMatch(/\d\s?%|score|certainty|likelihood/i);
  });
});
