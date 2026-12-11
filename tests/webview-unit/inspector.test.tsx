import { cleanup, within } from '@testing-library/react';
import { afterEach, beforeAll, describe, expect, it } from 'vitest';
import type {
  ConfigurationFinding,
  ScanResultsPayload,
  SourceFinding,
} from '@outboundlens/contracts';
import { installFlowStubs } from './flow-stubs.ts';
import { evidenceItems, inspector, showInspector, text } from './inspector-fixture.ts';
import { owned, setting, source } from './view-fixtures.ts';

const DEP = '1'.padStart(32, 'd');
const NOTE =
  'This is what the repository contains. It does not show what the application does when it runs.';
const INCOMPLETE = 'The scan reached a limit, so this list may be incomplete.';

const show = (
  findings: (ConfigurationFinding | SourceFinding)[],
  over: Partial<ScanResultsPayload> = {},
) => showInspector({ ...owned(findings), ...over }, DEP);

const only = (): string => {
  const [item, ...others] = evidenceItems();
  if (!item || others.length > 0) throw new Error('expected one item');
  return text(item);
};

describe('what the inspector shows', () => {
  beforeAll(installFlowStubs);
  afterEach(cleanup);

  it('heads it with the name and says what the dependency is', () => {
    show([setting()], {
      dependencies: [{ id: DEP, category: 'database', product: 'sql-server', status: 'confirmed' }],
    });
    const panel = inspector();

    expect(within(panel).getByRole('heading', { level: 2 }).textContent).toBe(
      'orders-db.invalid/Orders',
    );
    expect(text(panel)).toContain('Database · SQL Server');
    expect(text(panel)).toContain('Confirmed');
    expect(text(panel)).toContain('Server=orders-db.invalid;Database=Orders;Password=***');
    expect(within(panel).getByRole('button', { name: 'Show in list' })).toBeTruthy();
    expect(within(panel).getByRole('button', { name: 'Close' })).toBeTruthy();
  });

  it('says what an unresolved dependency refers to instead of an address', () => {
    show(
      [
        setting({
          status: 'unresolved',
          maskedValue: '',
          references: [{ type: 'environment_variable', name: 'ORDERS_URL' }],
        }),
      ],
      { dependencies: [{ id: DEP, category: 'http-api', status: 'unresolved' }] },
    );

    expect(text(inspector())).toContain('Refers to: environment variable ORDERS_URL');
  });

  it('says that the evidence is not what happens at run time', () => {
    show([setting()]);

    expect(text(inspector())).toContain(NOTE);
  });

  it.each([
    [[setting()], '1 piece of evidence'],
    [[setting(), source()], '2 pieces of evidence'],
  ])('counts the evidence', (findings, count) => {
    show(findings);

    expect(within(inspector()).getByRole('heading', { level: 3 }).textContent).toContain(count);
    expect(evidenceItems()).toHaveLength(findings.length);
  });

  it('says the list may be incomplete only when the scan reached a limit', () => {
    show([setting()]);
    expect(text(inspector())).not.toContain(INCOMPLETE);
    cleanup();

    show([setting()], {
      diagnostics: [
        {
          code: 'scan.file_too_large',
          severity: 'warning',
          message: 'A file was too large.',
          source: 'analyzer',
        },
      ],
    });
    expect(text(inspector())).toContain(INCOMPLETE);
  });

  it('shows a configuration entry with its place, key, environment and references', () => {
    show([
      setting({ id: '2'.repeat(32) }),
      setting({
        id: '3'.repeat(32),
        location: { filePath: 'src/Api/appsettings.Development.json', line: 4, column: 5 },
        maskedValue: 'Server=localhost;Database=Orders',
        environmentVariant: 'Development',
        references: [{ type: 'secret_store', name: 'OrdersSecret' }],
      }),
    ]);
    const [development, base] = evidenceItems().map(text);

    expect(base).toContain('src/Api/appsettings.json:7:3');
    expect(base).toContain('Configuration');
    expect(base).toContain('Key: ConnectionStrings:OrdersDb');
    expect(base).not.toContain('Server=');
    expect(development).toContain('Development');
    expect(development).toContain('Server=localhost;Database=Orders');
    expect(development).toContain('Refers to: secret store OrdersSecret');
  });

  it('shows a configuration entry that has no line as its file alone', () => {
    show([setting({ location: { filePath: 'appsettings.json' } })]);

    expect(only()).toContain('appsettings.json');
    expect(only()).not.toContain('appsettings.json:');
  });

  it('shows a code reference with its place, class, method, kind and declaration', () => {
    show([source({ declaredAt: { filePath: 'src/Api/Urls.cs', line: 3, column: 9 } })]);

    expect(only()).toContain('src/Api/Orders.cs:12:5');
    expect(only()).toContain('Source');
    expect(only()).toContain('Class: OrdersClient');
    expect(only()).toContain('Method: Configure');
    expect(only()).toContain('HttpClient.BaseAddress');
    expect(only()).toContain('Declared at src/Api/Urls.cs:3');
    expect(only()).not.toContain('not known');
  });

  it.each([
    ['both are unknown', {}, ['Class and method not known'], ['Class:', 'Method:']],
    [
      'only the class is known',
      { containingType: 'OrdersClient' },
      ['Class: OrdersClient', 'Method not known'],
      ['Class not known', 'Class and method not known'],
    ],
    [
      'only the method is known',
      { containingMember: 'Warm' },
      ['Method: Warm', 'Class not known'],
      ['Method not known', 'Class and method not known'],
    ],
  ])('says so when %s', (_, known, present, absent) => {
    const finding = source();
    delete finding.containingType;
    delete finding.containingMember;

    show([{ ...finding, ...known }]);

    for (const words of present) expect(only()).toContain(words);
    for (const words of absent) expect(only()).not.toContain(words);
  });

  it('names folders only when there are several', () => {
    show([setting()]);
    expect(only()).not.toContain('shop ›');
    cleanup();

    show([setting()], { folderNames: ['shop', 'billing'] });
    expect(only()).toContain('shop › src/Api/appsettings.json:7:3');
  });

  it('keeps the markers the list view has', () => {
    show([source({ status: 'inferred', isLocal: true, isGitIgnored: true })]);
    const tags = [...(evidenceItems()[0]?.querySelectorAll('.tag') ?? [])].map(
      (t) => t.textContent,
    );

    expect(tags).toEqual(['Source', 'Inferred', 'Local', 'Git-ignored']);
  });

  it('says nothing about callers or about the code running', () => {
    show([source(), setting()]);

    expect(text(inspector()).replace(NOTE, '')).not.toMatch(/call(s|ed|er)|invoke|execut|runs\b/i);
  });

  it('shows markup from the repository as text', () => {
    show([
      source({
        label: '<img src=x onerror=alert(1)>',
        containingType: '<script>alert(1)</script>',
      }),
    ]);

    expect(inspector().querySelector('img, script')).toBeNull();
    expect(text(inspector())).toContain('<script>alert(1)</script>');
  });

  it('shows only what was masked', () => {
    show([setting({ maskedValue: 'Server=db;Password=***' })]);

    expect(document.body.innerHTML).not.toContain('OUTBOUNDLENS_CANARY');
  });
});
