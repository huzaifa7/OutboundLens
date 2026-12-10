import { act, cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type {
  ConfigurationFinding,
  Diagnostic,
  ScanResultsPayload,
  ScanStatusPayload,
} from '@outboundlens/contracts';
import { App } from '../../src/webview/src/App.tsx';
import { createBridge } from '../../src/webview/src/bridge.ts';
import { FakeVsCode } from './fake-vscode.ts';

const finding = (over: Partial<ConfigurationFinding> = {}): ConfigurationFinding => ({
  id: '0123456789abcdef0123456789abcdef',
  status: 'confirmed',
  kind: 'connection_string',
  label: 'orders-db.invalid/Orders',
  maskedValue: 'Server=orders-db.invalid;Database=Orders;Password=***',
  location: { filePath: 'src/Api/appsettings.json', line: 7, column: 3 },
  workspaceFolder: 0,
  configKeyPath: 'ConnectionStrings:OrdersDb',
  isLocal: false,
  isGitIgnored: false,
  ...over,
});

const unresolved = finding({
  id: 'ffffffffffffffffffffffffffffffff',
  status: 'unresolved',
  kind: 'unknown',
  label: 'BaseUrl',
  maskedValue: '***',
  configKeyPath: 'Billing:BaseUrl',
  references: [{ type: 'environment_variable', name: 'BILLING_URL' }],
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

const section = (name: RegExp): HTMLElement => screen.getByRole('region', { name });
const announcement = (): HTMLElement => screen.getByTestId('scan-announcement');

const summary = {
  state: 'complete' as const,
  configFilesFound: 1,
  filesAnalysed: 1,
  filesSkipped: 0,
  filesFailed: 0,
  findingCount: 2,
  diagnosticCount: 0,
  durationMs: 10,
};

describe('scan results view', () => {
  afterEach(cleanup);

  it('says nothing has been scanned yet, with no result sections', () => {
    renderApp();

    expect(announcement().textContent).toBe('Not scanned yet.');
    expect(screen.queryByRole('region')).toBeNull();
  });

  it('asks the host to scan from a keyboard-operable button, choosing no folders itself', async () => {
    const user = userEvent.setup();
    const { vscode } = renderApp();

    screen.getByRole('button', { name: 'Scan workspace' }).focus();
    await user.keyboard('{Enter}');
    await user.keyboard(' ');

    expect(vscode.ofType('webview/requestScan')).toEqual([
      { protocolVersion: '1.2', type: 'webview/requestScan', payload: {} },
      { protocolVersion: '1.2', type: 'webview/requestScan', payload: {} },
    ]);
  });

  it('keeps focus on the button and ignores presses while a scan runs', async () => {
    const user = userEvent.setup();
    const { vscode, status } = renderApp();
    const button = screen.getByRole('button', { name: 'Scan workspace' });
    button.focus();
    status({ state: 'running' });

    await user.keyboard('{Enter}');

    expect(button.getAttribute('aria-disabled')).toBe('true');
    expect(document.activeElement).toBe(button);
    expect(vscode.ofType('webview/requestScan')).toEqual([]);
  });

  it('announces each state politely', () => {
    const { status, results } = renderApp();
    expect(announcement().getAttribute('aria-live')).toBe('polite');

    status({ state: 'running' });
    expect(announcement().textContent).toBe('Scanning…');

    results({ findings: [finding(), unresolved] });
    status({ state: 'complete', summary });
    expect(announcement().textContent).toBe('Scan complete: 1 dependency, 1 unresolved.');
  });

  it('shows progress outside the announced text, so it is not read out repeatedly', () => {
    const { status } = renderApp();

    status({
      state: 'running',
      progress: { directoriesVisited: 12, filesAnalysed: 3, findingsSoFar: 5 },
    });

    expect(announcement().textContent).toBe('Scanning…');
    expect(screen.getByText('3 files analysed, 5 results so far')).toBeTruthy();
  });

  it('lists dependencies and unresolved values in sections with counts', () => {
    const { results } = renderApp();

    results({ findings: [finding(), unresolved, finding({ id: '1'.repeat(32) })] });

    expect(within(section(/^Dependencies \(2\)$/)).getAllByRole('listitem')).toHaveLength(2);
    expect(within(section(/^Unresolved \(1\)$/)).getAllByRole('listitem')).toHaveLength(1);
  });

  it('shows every detail of a finding', () => {
    const { results } = renderApp();

    results({ findings: [finding({ environmentVariant: 'Production' })] });

    const text = within(section(/^Dependencies/)).getByRole('listitem').textContent;
    for (const detail of [
      'orders-db.invalid/Orders',
      'Connection string',
      'Confirmed',
      'Server=orders-db.invalid;Database=Orders;Password=***',
      'src/Api/appsettings.json:7',
      'ConnectionStrings:OrdersDb',
      'Production',
    ]) {
      expect(text).toContain(detail);
    }
    expect(text).not.toContain('Local');
  });

  it('marks local and inferred findings in words, not only by style', () => {
    const { results } = renderApp();

    results({ findings: [finding({ isLocal: true, status: 'inferred' })] });

    const item = within(section(/^Dependencies/)).getByRole('listitem');
    expect(within(item).getByText('Local')).toBeTruthy();
    expect(within(item).getByText('Inferred')).toBeTruthy();
  });

  it('names the folder only when there is more than one', () => {
    const { results } = renderApp();
    results({ findings: [finding()], folderNames: ['shop'] });
    expect(screen.getByRole('listitem').textContent).not.toContain('shop');

    results({ findings: [finding({ workspaceFolder: 1 })], folderNames: ['shop', 'billing'] });

    expect(screen.getByRole('listitem').textContent).toContain('billing');
  });

  it('appends batches and replaces on reset', () => {
    const { results } = renderApp();

    results({ findings: [finding()] });
    results({ reset: false, findings: [finding({ id: '1'.repeat(32) })] });
    expect(screen.getAllByRole('listitem')).toHaveLength(2);

    results({ findings: [] });
    expect(screen.queryAllByRole('listitem')).toEqual([]);
  });

  it('shows what an unresolved entry refers to, with the name only when there is one', () => {
    const vscode = new FakeVsCode();
    render(<App bridge={createBridge(vscode)} />);

    act(() => {
      vscode.deliver({
        protocolVersion: '1.2',
        type: 'host/scanResults',
        payload: {
          reset: true,
          findings: [
            finding({
              status: 'unresolved',
              kind: 'unknown',
              references: [
                { type: 'environment_variable', name: 'API_URL' },
                { type: 'placeholder' },
                { type: 'secret_store', name: 'Key Vault reference' },
              ],
            }),
          ],
          sourceFindings: [],
          diagnostics: [],
          folderNames: ['shop'],
        },
      });
    });

    expect(screen.getByRole('listitem').textContent).toContain(
      'Refers to: environment variable API_URL, placeholder, secret store Key Vault reference',
    );
    expect(screen.getByRole('heading', { name: 'Unresolved (1)' })).toBeTruthy();
  });

  const malformed: Diagnostic = {
    code: 'scan.file_malformed',
    severity: 'warning',
    message: 'The file could not be parsed.',
    source: 'analyzer',
    location: { filePath: 'appsettings.Broken.json', line: 4 },
    workspaceFolder: 1,
  };

  it('lists problems with their severity, reason and location', () => {
    const { results } = renderApp();

    results({ diagnostics: [malformed], folderNames: ['shop'] });

    const problems = section(/^Problems \(1\)/);
    expect(within(problems).getByRole('listitem').textContent).toBe(
      'WarningThe file could not be parsed.appsettings.Broken.json:4',
    );
  });

  it('names the folder of a problem when there are several folders', () => {
    const { results } = renderApp();

    results({ diagnostics: [malformed], folderNames: ['shop', 'billing'] });

    expect(section(/^Problems/).textContent).toContain('billing › appsettings.Broken.json:4');
  });

  it('shows a problem that has no file', () => {
    const { results } = renderApp();

    results({
      diagnostics: [
        {
          code: 'scan.result_limit_reached',
          severity: 'warning',
          message: 'Stopped.',
          source: 'analyzer',
        },
      ],
    });

    expect(within(section(/^Problems/)).getByRole('listitem').textContent).toBe('WarningStopped.');
  });

  it('offers Cancel only while scanning, and keeps keyboard focus in the panel', async () => {
    const user = userEvent.setup();
    const { vscode, status } = renderApp();
    expect(screen.queryByRole('button', { name: 'Cancel' })).toBeNull();

    status({ state: 'running' });
    screen.getByRole('button', { name: 'Cancel' }).focus();
    await user.keyboard('{Enter}');

    expect(vscode.ofType('webview/cancelScan')).toEqual([
      { protocolVersion: '1.2', type: 'webview/cancelScan', payload: {} },
    ]);
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Scan workspace' }));
    status({ state: 'cancelled' });
    expect(screen.queryByRole('button', { name: 'Cancel' })).toBeNull();
  });

  it.each<[string, ScanStatusPayload, string]>([
    [
      'no configuration files',
      { state: 'complete', summary: { ...summary, configFilesFound: 0, findingCount: 0 } },
      'Scan complete: no configuration or source files found.',
    ],
    [
      'a partial scan',
      { state: 'partial', summary: { ...summary, state: 'partial' } },
      'Scan finished with problems, so results may be incomplete: 0 dependencies, 0 unresolved.',
    ],
    [
      'a cancelled scan',
      { state: 'cancelled' },
      'Scan cancelled: 0 dependencies, 0 unresolved found before it stopped.',
    ],
    [
      'a failed scan',
      {
        state: 'failed',
        diagnostic: {
          code: 'analyzer.timeout',
          severity: 'error',
          message: 'It took too long.',
          source: 'extension',
        },
      },
      'Scan failed. It took too long.',
    ],
    ['no open folder', { state: 'no_workspace' }, 'Open a folder to scan it.'],
  ])('announces %s', (_name, payload, text) => {
    const { status } = renderApp();

    status(payload);

    expect(announcement().textContent).toBe(text);
  });

  it('says in text when a result comes from a Git-ignored file', () => {
    const { results } = renderApp();

    results({ findings: [finding({ isGitIgnored: true }), unresolved] });

    expect(within(section(/^Dependencies/)).getByText('Git-ignored')).toBeTruthy();
    expect(within(section(/^Unresolved/)).queryByText('Git-ignored')).toBeNull();
  });

  it('never persists results in the Webview (FR-016)', () => {
    const setState = vi.fn();
    const vscode = Object.assign(new FakeVsCode(), { setState, getState: vi.fn() });
    const storage = vi.spyOn(Storage.prototype, 'setItem');
    render(<App bridge={createBridge(vscode)} />);

    act(() => {
      vscode.deliver({
        protocolVersion: '1.2',
        type: 'host/scanResults',
        payload: {
          reset: true,
          findings: [finding()],
          sourceFindings: [],
          diagnostics: [],
          folderNames: ['shop'],
        },
      });
      vscode.deliver({
        protocolVersion: '1.2',
        type: 'host/scanStatus',
        payload: { state: 'complete', summary },
      });
    });

    expect(screen.getByRole('listitem')).toBeTruthy();
    expect(setState).not.toHaveBeenCalled();
    expect(storage).not.toHaveBeenCalled();
    storage.mockRestore();
  });

  it('renders text from the repository as text, never as markup', () => {
    const { results } = renderApp();
    const markup = '<img src=x onerror="alert(1)">';

    results({
      findings: [
        finding({
          label: markup,
          maskedValue: markup,
          configKeyPath: markup,
          environmentVariant: markup,
          location: { filePath: markup, line: 1 },
        }),
      ],
      folderNames: [markup, 'b'],
    });

    expect(document.querySelector('img')).toBeNull();
    expect(screen.getByRole('listitem').textContent).toContain(markup);
  });

  it('says when no folder is open and when the scan failed', () => {
    const { status } = renderApp();

    status({ state: 'no_workspace' });
    expect(announcement().textContent).toBe('Open a folder to scan it.');

    status({
      state: 'failed',
      diagnostic: {
        code: 'analyzer.exit_nonzero',
        severity: 'error',
        message: 'The analyzer stopped.',
        source: 'extension',
      },
    });
    expect(announcement().textContent).toBe('Scan failed. The analyzer stopped.');
  });
});
