import { act, cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { App } from '../../src/webview/src/App.tsx';
import { createBridge } from '../../src/webview/src/bridge.ts';
import { NOT_SCANNED, withResults } from '../../src/webview/src/results/scan-state.ts';
import { attributionRecords } from './attribution-records.ts';
import { FakeVsCode } from './fake-vscode.ts';

const ID = '6f1c2b4e-8a1d-4a53-9a0e-2d6f0e7b9c11';

function renderApp(): FakeVsCode {
  const vscode = new FakeVsCode();
  render(<App bridge={createBridge(vscode)} />);
  return vscode;
}

describe('App', () => {
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it('holds attribution records, appending them until a reset replaces them', () => {
    const records = attributionRecords('0'.repeat(32));
    const payload = {
      reset: false,
      findings: [],
      sourceFindings: [],
      applications: [records.application],
      reviewProjects: [records.reviewProject],
      dependencies: [records.dependency],
      attributions: [records.attribution],
      unassigned: [records.unassigned],
      diagnostics: [],
      folderNames: ['shop'],
    };

    const twice = withResults(withResults(NOT_SCANNED, payload), payload);

    expect(twice.applications).toHaveLength(2);
    expect(twice.reviewProjects).toHaveLength(2);
    expect(twice.dependencies).toHaveLength(2);
    expect(twice.attributions).toHaveLength(2);
    expect(twice.unassigned).toHaveLength(2);
    expect(withResults(twice, { ...payload, reset: true }).applications).toHaveLength(1);
  });

  it('sends webview/ready once on mount', () => {
    const vscode = renderApp();
    expect(vscode.ofType('webview/ready')).toEqual([
      { protocolVersion: '1.4', type: 'webview/ready', payload: {} },
    ]);
  });

  it('answers host/ping with a matching webview/pong', () => {
    const vscode = renderApp();
    act(() => {
      vscode.deliver({
        protocolVersion: '1.0',
        type: 'host/ping',
        requestId: ID,
        payload: { nonce: 'abcdefghijklmnop' },
      });
    });
    expect(vscode.ofType('webview/pong')).toEqual([
      {
        protocolVersion: '1.4',
        type: 'webview/pong',
        requestId: ID,
        payload: { nonce: 'abcdefghijklmnop' },
      },
    ]);
  });

  it('drops invalid or unknown host messages', () => {
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const vscode = renderApp();
    act(() => {
      vscode.deliver({
        protocolVersion: '1.0',
        type: 'host/ping',
        requestId: 'nope',
        payload: { nonce: 'abcdefghijklmnop' },
      });
      vscode.deliver({ protocolVersion: '1.0', type: 'host/evil', payload: {} });
    });
    expect(vscode.ofType('webview/pong')).toEqual([]);
  });

  it('requests analyzer health from a keyboard-operable button and announces the result politely', async () => {
    const user = userEvent.setup();
    const vscode = renderApp();
    const status = screen.getByRole('status');
    expect(status.getAttribute('aria-live')).toBe('polite');

    await user.tab();
    const button = screen.getByRole('button', { name: 'Check analyzer' });
    expect(document.activeElement).toBe(button);
    await user.keyboard('{Enter}');

    const [request] = vscode.ofType('webview/requestAnalyzerHealth');
    expect(request).toMatchObject({
      protocolVersion: '1.4',
      type: 'webview/requestAnalyzerHealth',
      payload: {},
    });
    expect(status.textContent).toMatch(/Checking/);

    act(() => {
      vscode.deliver({
        protocolVersion: '1.0',
        type: 'host/analyzerHealth',
        requestId: request?.['requestId'],
        payload: {
          state: 'ok',
          health: {
            status: 'ok',
            placeholder: true,
            analyzerVersion: '0.1.0',
            runtimeVersion: '10.0.15',
            supportedProtocolVersions: ['1.0'],
            capabilities: [],
          },
        },
      });
    });
    expect(status.textContent).toBe('Analyzer connected (placeholder) v0.1.0');
  });

  it('renders a diagnostic as plain text, never as markup', () => {
    const vscode = renderApp();
    act(() => {
      vscode.deliver({
        protocolVersion: '1.0',
        type: 'host/analyzerHealth',
        payload: {
          state: 'error',
          diagnostic: {
            code: 'analyzer.runtime_not_found',
            severity: 'error',
            message: '<img src=x onerror="alert(1)"> Install .NET 10.',
            source: 'extension',
          },
        },
      });
    });
    const status = screen.getByRole('status');
    expect(status.textContent).toContain('<img src=x onerror="alert(1)"> Install .NET 10.');
    expect(status.querySelector('img')).toBeNull();
  });

  it('keeps keyboard focus on the button while a check runs, ignoring repeat presses (T090)', async () => {
    const user = userEvent.setup();
    const vscode = renderApp();
    const button = screen.getByRole('button', { name: 'Check analyzer' });
    button.focus();
    await user.keyboard('{Enter}');

    // A disabled button would drop focus out of the panel, so it is only marked aria-disabled.
    expect(button.hasAttribute('disabled')).toBe(false);
    expect(button.getAttribute('aria-disabled')).toBe('true');
    expect(document.activeElement).toBe(button);
    await user.keyboard('{Enter}');
    expect(vscode.ofType('webview/requestAnalyzerHealth')).toHaveLength(1);

    const [request] = vscode.ofType('webview/requestAnalyzerHealth');
    act(() => {
      vscode.deliver({
        protocolVersion: '1.0',
        type: 'host/analyzerHealth',
        requestId: request?.['requestId'],
        payload: {
          state: 'ok',
          health: {
            status: 'ok',
            placeholder: true,
            analyzerVersion: '0.1.0',
            runtimeVersion: '10.0.15',
            supportedProtocolVersions: ['1.0'],
            capabilities: [],
          },
        },
      });
    });
    expect(button.getAttribute('aria-disabled')).toBe('false');
    await user.keyboard('{Enter}');
    expect(vscode.ofType('webview/requestAnalyzerHealth')).toHaveLength(2);
  });

  it('activates the button with Space too', async () => {
    const user = userEvent.setup();
    const vscode = renderApp();
    screen.getByRole('button', { name: 'Check analyzer' }).focus();
    await user.keyboard(' ');
    expect(vscode.ofType('webview/requestAnalyzerHealth')).toHaveLength(1);
  });
});
