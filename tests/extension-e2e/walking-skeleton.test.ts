import assert from 'node:assert/strict';
import * as vscode from 'vscode';
import { CANARY, EXTENSION_ID, requestAnalyzerHealth } from '../editor-support/harness.ts';
import type { OutboundLensTestApi } from '../../src/extension/src/test-api.ts';

/** The walking skeleton end to end: host ↔ Webview ↔ analyzer (FR-027, FR-028, SC-008, SC-011). */
describe('walking skeleton', () => {
  let api: OutboundLensTestApi;

  it('activates in under 500 ms (SC-011)', async () => {
    const extension = vscode.extensions.getExtension<OutboundLensTestApi>(EXTENSION_ID);
    assert.ok(extension);
    assert.equal(extension.isActive, false, 'the extension must activate lazily, on its command');

    // SC-011 measures activation time as VS Code reports it: from the bundle's first statement until
    // activate() returns. The time from issuing the command is logged too, but not asserted: it also
    // includes the editor queueing the activation behind its own built-in extensions at startup.
    const started = performance.now();
    const opened = vscode.commands.executeCommand('outboundLens.open');
    api = await extension.activate();
    const endToEndMs = performance.now() - started;
    await opened;

    const activationMs = api.activationMs();
    assert.ok(activationMs !== undefined, 'the bundle banner did not record a start time');
    console.log(
      `[SC-011] activation: ${activationMs.toFixed(0)} ms (from command: ${endToEndMs.toFixed(0)} ms)`,
    );
    assert.ok(activationMs < 500, `activation took ${activationMs.toFixed(0)} ms`);
  });

  it('completes a validated host ↔ Webview round-trip (FR-028)', async () => {
    await api.whenPanelReady();
    const { roundTripMs } = await api.pingWebview();
    assert.ok(roundTripMs >= 0);
  });

  it('shows the placeholder analyzer health', async () => {
    const { message } = await requestAnalyzerHealth(api);
    assert.equal(message.payload.state, 'ok', JSON.stringify(message.payload));
    assert.equal(message.payload.health.placeholder, true);
  });

  it('scans the open folder from one command and shows masked results (F1)', async () => {
    await vscode.commands.executeCommand('outboundLens.scan');
    await api.whenScanFinished();

    const status = api.scanStatus();
    // The fixture holds one deliberately broken file.
    assert.equal(status.state, 'partial', JSON.stringify(status));
    const results = api.scanResults();
    const { findings, diagnostics, dependencies } = results;
    assert.ok(findings.some((f) => f.maskedValue.includes('Password=***')));
    assert.ok(findings.some((f) => f.status === 'unresolved'));
    assert.ok(diagnostics.some((d) => d.code === 'scan.file_malformed'));
    assert.ok(dependencies.length > 0, 'no dependency was organised from the results');
    // Everything the panel receives, including applications and their relationships.
    const shown = JSON.stringify(results);
    assert.ok(!shown.includes('OUTBOUNDLENS_CANARY'), 'a planted secret reached the results');
    // The panel is still answering after receiving them, with the graph drawn.
    await api.pingWebview();
  });

  it('remembers the graph view without holding any secret (F5, SC-008)', async () => {
    const { dependencies } = api.scanResults();
    const selectedId = dependencies[0]?.id;
    assert.ok(selectedId !== undefined);
    const saved = { view: 'graph', selectedId, moved: [{ id: selectedId, x: 40, y: 80 }] };
    const outcome = api.injectRawWebviewMessage({
      protocolVersion: '1.7',
      type: 'webview/saveGraphView',
      payload: saved,
    });
    assert.deepEqual(outcome, { accepted: true, type: 'webview/saveGraphView' });
    assert.deepEqual(api.graphView(), saved);
    assert.ok(!JSON.stringify(api.graphView()).includes('OUTBOUNDLENS_CANARY'));
    await api.pingWebview();
  });

  it('inspects a dependency without a secret reaching the view state or log (F6, SC-007)', async () => {
    const { dependencies, attributions, unassigned, findings } = api.scanResults();
    // A dependency whose configuration holds a planted password.
    const secret = findings.find((f) => f.maskedValue.includes('Password=***'));
    assert.ok(secret);
    const records = [...attributions, ...unassigned];
    const inspected = dependencies.find((d) =>
      records.some((r) => r.dependencyId === d.id && r.findingIds.includes(secret.id)),
    );
    assert.ok(inspected);

    // What the inspector sends: the selection and its scroll, then each piece of evidence opened.
    const send = (type: string, payload: unknown) =>
      api.injectRawWebviewMessage({ protocolVersion: '1.7', type, payload });
    const view = { view: 'graph', selectedId: inspected.id, inspectorScroll: 40, moved: [] };
    assert.equal(send('webview/saveGraphView', view).accepted, true);
    const opened = vscode.window.onDidChangeActiveTextEditor;
    const shown = new Promise<void>((resolve) => {
      const listener = opened((editor) => {
        if (!editor) return;
        listener.dispose();
        resolve();
      });
    });
    const open = send('webview/openSource', {
      workspaceFolder: secret.workspaceFolder,
      findingId: secret.id,
      target: 'use',
      placement: 'beside',
      keepFocus: false,
    });
    assert.equal(open.accepted, true);
    await shown;

    assert.deepEqual(api.graphView(), view);
    assert.ok(!JSON.stringify(api.graphView()).includes('OUTBOUNDLENS_CANARY'));
    assert.ok(!api.logOutput().join('\n').includes('OUTBOUNDLENS_CANARY'));
  });

  it('remembers the filters, and never writes the typed text to the log (F7, SC-009)', async () => {
    const send = (type: string, payload: unknown) =>
      api.injectRawWebviewMessage({ protocolVersion: '1.7', type, payload });
    // The Webview cannot be typed into from here, so the canary is sent as the search text.
    const filters = { categories: ['database'], excludeUnclassified: true, search: CANARY };
    const view = { view: 'graph', moved: [], filters };
    assert.equal(send('webview/saveGraphView', view).accepted, true);

    assert.deepEqual(api.graphView(), view);
    assert.deepEqual(Object.keys(api.graphView().filters ?? {}).sort(), [
      'categories',
      'excludeUnclassified',
      'search',
    ]);
    // A panel that is closed and opened again asks for the view, and the filters are still there.
    assert.equal(send('webview/ready', {}).accepted, true);
    assert.deepEqual(api.graphView().filters, filters);
    await api.pingWebview();
    assert.ok(!api.logOutput().join('\n').includes(CANARY), 'the search text reached the log');

    // Leave nothing behind for the tests that follow.
    assert.equal(send('webview/saveGraphView', { view: 'graph', moved: [] }).accepted, true);
  });

  it('rejects an unknown Webview message type', () => {
    const outcome = api.injectRawWebviewMessage({
      protocolVersion: '1.0',
      type: 'webview/runShell',
      payload: { command: CANARY },
    });
    assert.deepEqual(outcome, { accepted: false, reason: 'type_not_allowed' });
    assert.ok(api.logOutput().some((line) => line.startsWith('webview.message_rejected')));
  });

  it('never writes the canary secret to the OutboundLens log (SC-008)', () => {
    api.injectRawWebviewMessage({
      protocolVersion: '1.0',
      type: 'webview/ready',
      payload: { token: CANARY },
    });
    const log = api.logOutput().join('\n');
    assert.ok(log.length > 0, 'nothing was logged');
    assert.ok(!log.includes(CANARY), 'the canary appears in the log');
  });
});
