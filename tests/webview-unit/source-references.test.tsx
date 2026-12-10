import { act, cleanup, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import type { ScanResultsPayload, ScanStatusPayload, SourceFinding } from '@outboundlens/contracts';
import { App } from '../../src/webview/src/App.tsx';
import { createBridge } from '../../src/webview/src/bridge.ts';
import { FakeVsCode } from './fake-vscode.ts';

const source = (over: Partial<SourceFinding> = {}): SourceFinding => ({
  id: '1123456789abcdef0123456789abcdef',
  groupKey: over.id ?? '1123456789abcdef0123456789abcdef',
  status: 'confirmed',
  category: 'http-api',
  literalType: 'web_address',
  label: 'orders.invalid',
  maskedValue: 'https://orders.invalid/v1',
  patternId: 'http.baseAddress',
  api: 'HttpClient.BaseAddress',
  location: { filePath: 'src/Api/Orders.cs', line: 12, column: 5 },
  workspaceFolder: 0,
  containingType: 'OrdersClient',
  containingMember: 'Configure',
  isLocal: false,
  isGitIgnored: false,
  ...over,
});

function renderApp() {
  const vscode = new FakeVsCode();
  render(<App bridge={createBridge(vscode)} />);
  const status = (payload: ScanStatusPayload): void => {
    act(() => {
      vscode.deliver({ protocolVersion: '1.2', type: 'host/scanStatus', payload });
    });
  };
  const results = (payload: Partial<ScanResultsPayload>): void => {
    act(() => {
      vscode.deliver({
        protocolVersion: '1.2',
        type: 'host/scanResults',
        payload: {
          reset: true,
          findings: [],
          sourceFindings: [],
          diagnostics: [],
          folderNames: ['shop'],
          ...payload,
        },
      });
    });
  };
  return { vscode, status, results };
}

const references = (): HTMLElement => screen.getByRole('region', { name: /^Source references/ });
/** The entries of the section, one per destination. */
const groups = (): HTMLElement[] => [
  ...references().querySelectorAll<HTMLElement>('ul.findings > li'),
];
const entry = (): string => {
  const [only, ...others] = groups();
  expect(others).toEqual([]);
  return only?.textContent ?? '';
};
const announcement = (): string => screen.getByTestId('scan-announcement').textContent;

const summary = {
  state: 'complete' as const,
  configFilesFound: 0,
  sourceFilesFound: 3,
  filesAnalysed: 3,
  filesSkipped: 0,
  filesFailed: 0,
  findingCount: 1,
  diagnosticCount: 0,
  durationMs: 10,
};

describe('source references', () => {
  afterEach(cleanup);

  it('lists them in their own section, between unresolved values and problems', () => {
    const { results } = renderApp();

    results({ sourceFindings: [source()] });

    expect(
      screen.getAllByRole('heading', { level: 2 }).map((heading) => heading.textContent),
    ).toEqual(['Dependencies (0)', 'Unresolved (0)', 'Source references (1)', 'Problems (0)']);
    expect(references().textContent).toContain(
      'References found in source code. They do not show that the code runs.',
    );
  });

  it('shows the label, category, status, value and where the reference is', () => {
    const { results } = renderApp();

    results({ sourceFindings: [source()] });

    for (const text of [
      'orders.invalid',
      'HTTP API',
      'Confirmed',
      'https://orders.invalid/v1',
      'src/Api/Orders.cs:12',
      'OrdersClient.Configure',
      'HttpClient.BaseAddress',
    ]) {
      expect(entry()).toContain(text);
    }
    expect(entry()).not.toContain('Local');
    expect(entry()).not.toContain('Git-ignored');
  });

  it.each<[SourceFinding['category'], string]>([
    ['database', 'Database'],
    ['messaging', 'Messaging'],
    ['cache', 'Cache'],
    ['storage', 'Storage'],
    ['other', 'Unknown'],
  ])('names the category %s as %s', (category, text) => {
    const { results } = renderApp();

    results({ sourceFindings: [source({ category })] });

    expect(entry()).toContain(text);
  });

  it('marks local, Git-ignored and inferred references in words', () => {
    const { results } = renderApp();

    results({
      sourceFindings: [source({ status: 'inferred', isLocal: true, isGitIgnored: true })],
    });

    for (const text of ['Inferred', 'Local', 'Git-ignored']) expect(entry()).toContain(text);
  });

  it.each<[NonNullable<SourceFinding['reference']>, string]>([
    [{ type: 'configuration_key', name: 'Orders:Url' }, 'Refers to: configuration key Orders:Url'],
    [
      { type: 'environment_variable', name: 'ORDERS_URL' },
      'Refers to: environment variable ORDERS_URL',
    ],
    [{ type: 'expression' }, 'Refers to: a value set elsewhere in the code'],
  ])('says what an unresolved reference points at', (reference, text) => {
    const { results } = renderApp();

    results({
      sourceFindings: [
        source({ status: 'unresolved', literalType: 'none', maskedValue: '', reference }),
      ],
    });

    expect(entry()).toContain(text);
    expect(entry()).toContain('Unresolved');
    expect(within(references()).queryByRole('code')).toBeNull();
  });

  it('omits the class and method when the analyzer does not give them', () => {
    const { results } = renderApp();
    const bare = source();
    delete bare.containingType;
    delete bare.containingMember;

    results({ sourceFindings: [bare] });

    expect(entry()).not.toContain('OrdersClient');
  });

  it('names the folder only when there is more than one', () => {
    const { results } = renderApp();

    results({ sourceFindings: [source()], folderNames: ['shop'] });
    expect(entry()).not.toContain('shop ›');

    results({ sourceFindings: [source({ workspaceFolder: 1 })], folderNames: ['shop', 'billing'] });
    expect(entry()).toContain('billing › src/Api/Orders.cs:12');
  });

  it('appends batches and replaces on reset', () => {
    const { results } = renderApp();

    results({ sourceFindings: [source()] });
    results({ reset: false, sourceFindings: [source({ id: '2'.repeat(32) })] });
    expect(groups()).toHaveLength(2);

    results({});
    expect(screen.queryByRole('region')).toBeNull();
  });

  it('renders text from the repository as text, never as markup', () => {
    const { results } = renderApp();
    const markup = '<img src=x onerror=alert(1)>';

    results({ sourceFindings: [source({ label: markup, containingType: markup })] });

    expect(references().querySelector('img')).toBeNull();
    expect(entry()).toContain(markup);
  });

  it('counts them when announcing the result', () => {
    const { results, status } = renderApp();

    results({ sourceFindings: [source()] });
    status({ state: 'complete', summary });

    expect(announcement()).toBe('Scan complete: 0 dependencies, 0 unresolved, 1 source reference.');
  });

  const opened = (vscode: FakeVsCode): unknown[] =>
    vscode.posted.filter((m) => (m as { type: string }).type === 'webview/openSource');

  it('opens an occurrence from a button, sending ids only', () => {
    const { results, vscode } = renderApp();
    results({ sourceFindings: [source()] });

    const button = within(references()).getByRole('button', { name: /src\/Api\/Orders\.cs:12/ });
    expect(button.textContent).toBe(
      'src/Api/Orders.cs:12 · OrdersClient.Configure · HttpClient.BaseAddress',
    );
    expect(button.getAttribute('type')).toBe('button');
    act(() => {
      button.click();
    });

    expect(opened(vscode)).toEqual([
      {
        protocolVersion: '1.2',
        type: 'webview/openSource',
        payload: { workspaceFolder: 0, findingId: source().id, target: 'use' },
      },
    ]);
  });

  it('offers the declaration when the value is written somewhere else', () => {
    const { results, vscode } = renderApp();
    results({
      sourceFindings: [
        source({ declaredAt: { filePath: 'src/Api/Endpoints.cs', line: 3, column: 41 } }),
      ],
    });

    act(() => {
      within(references())
        .getByRole('button', { name: 'Declared at src/Api/Endpoints.cs:3' })
        .click();
    });

    expect(opened(vscode)).toMatchObject([{ payload: { target: 'declaration' } }]);
  });

  it('has no declaration button for a value written where it is used', () => {
    const { results } = renderApp();
    results({ sourceFindings: [source()] });

    expect(within(references()).queryByRole('button', { name: /^Declared at/ })).toBeNull();
  });

  describe('with a destination referred to several times', () => {
    const repeated = [
      source({ id: 'a'.repeat(32), groupKey: 'f'.repeat(32) }),
      source({
        id: 'b'.repeat(32),
        groupKey: 'f'.repeat(32),
        location: { filePath: 'src/Api/Refunds.cs', line: 40, column: 9 },
      }),
    ];

    it('shows one entry with a count and a button for every occurrence', () => {
      const { results, vscode } = renderApp();

      results({ sourceFindings: repeated });

      expect(screen.getByRole('heading', { name: 'Source references (1)' })).toBeDefined();
      expect(entry()).toContain('2 occurrences');
      const buttons = within(references()).getAllByRole('button');
      expect(buttons.map((b) => b.textContent.split(' · ')[0])).toEqual([
        'src/Api/Orders.cs:12',
        'src/Api/Refunds.cs:40',
      ]);
      act(() => {
        buttons[1]?.click();
      });
      expect(opened(vscode)).toMatchObject([{ payload: { findingId: 'b'.repeat(32) } }]);
    });

    it('is closed until opened, and is a native disclosure', () => {
      const { results } = renderApp();

      results({ sourceFindings: repeated });

      const disclosure = references().querySelector('details');
      expect(disclosure?.open).toBe(false);
      expect(disclosure?.querySelector('summary')?.textContent).toContain('orders.invalid');
    });

    it('shows a single occurrence without having to open it', () => {
      const { results } = renderApp();

      results({ sourceFindings: [source()] });

      expect(references().querySelector('details')?.open).toBe(true);
      expect(entry()).toContain('1 occurrence');
    });

    it('counts destinations, not occurrences, when announcing the result', () => {
      const { results, status } = renderApp();

      results({ sourceFindings: repeated });
      status({ state: 'complete', summary });

      expect(announcement()).toBe(
        'Scan complete: 0 dependencies, 0 unresolved, 1 source reference.',
      );
    });
  });

  it('says there was nothing to scan only when there were no files of either kind', () => {
    const { status } = renderApp();

    status({ state: 'complete', summary: { ...summary, sourceFilesFound: 0, findingCount: 0 } });
    expect(announcement()).toBe('Scan complete: no configuration or source files found.');

    status({ state: 'complete', summary: { ...summary, findingCount: 0 } });
    expect(announcement()).toBe('Scan complete: 0 dependencies, 0 unresolved.');
  });
});
