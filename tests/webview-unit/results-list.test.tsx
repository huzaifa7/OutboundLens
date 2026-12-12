import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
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

function renderApp() {
  const vscode = new FakeVsCode();
  render(<App bridge={createBridge(vscode)} />);
  fireEvent.click(screen.getByRole('button', { name: 'List' }));
  const status = (payload: ScanStatusPayload): void => {
    act(() => {
      vscode.deliver({ protocolVersion: '1.8', type: 'host/scanStatus', payload });
    });
  };
  const results = (payload: Partial<ScanResultsPayload>): void => {
    act(() => {
      vscode.deliver({
        protocolVersion: '1.8',
        type: 'host/scanResults',
        payload: {
          reset: true,
          applications: [],
          reviewProjects: [],
          dependencies: [],
          attributions: [],
          unassigned: [],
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
      { protocolVersion: '1.8', type: 'webview/requestScan', payload: {} },
      { protocolVersion: '1.8', type: 'webview/requestScan', payload: {} },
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
    const { status } = renderApp();
    expect(announcement().getAttribute('aria-live')).toBe('polite');

    status({ state: 'running' });
    expect(announcement().textContent).toBe('Scanning…');

    status({ state: 'complete', summary });
    expect(announcement().textContent).toBe(
      'Scan complete: 0 applications, 0 dependencies, 0 shared or unattributed.',
    );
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
      { protocolVersion: '1.8', type: 'webview/cancelScan', payload: {} },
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
      'Scan finished with problems, so results may be incomplete: 0 applications, 0 dependencies, 0 shared or unattributed.',
    ],
    [
      'a cancelled scan',
      { state: 'cancelled' },
      'Scan cancelled: 0 applications, 0 dependencies, 0 shared or unattributed found before it stopped.',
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

  it('never persists results in the Webview (FR-016)', () => {
    const setState = vi.fn();
    const vscode = Object.assign(new FakeVsCode(), { setState, getState: vi.fn() });
    const storage = vi.spyOn(Storage.prototype, 'setItem');
    render(<App bridge={createBridge(vscode)} />);
    fireEvent.click(screen.getByRole('button', { name: 'List' }));

    act(() => {
      vscode.deliver({
        protocolVersion: '1.8',
        type: 'host/scanResults',
        payload: {
          reset: true,
          applications: [],
          reviewProjects: [],
          dependencies: [],
          attributions: [],
          unassigned: [],
          findings: [finding()],
          sourceFindings: [],
          diagnostics: [],
          folderNames: ['shop'],
        },
      });
      vscode.deliver({
        protocolVersion: '1.8',
        type: 'host/scanStatus',
        payload: { state: 'complete', summary },
      });
    });

    expect(screen.getByText('orders-db.invalid/Orders')).toBeTruthy();
    expect(setState).not.toHaveBeenCalled();
    expect(storage).not.toHaveBeenCalled();
    storage.mockRestore();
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
