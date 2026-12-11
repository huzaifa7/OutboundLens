import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import * as vscode from 'vscode';
import { validateWebviewMessage, type ConfigurationFinding } from '@outboundlens/contracts';
import { openOutboundLens, waitFor } from '../editor-support/harness.ts';

interface Expected {
  file: string;
  line: number;
  keyPath: string;
  kind: string;
  status: string;
  maskedValue: string;
}

const describeFinding = (f: Expected): string =>
  [f.file, f.line, f.keyPath, f.kind, f.status, f.maskedValue].join('|');

const asExpected = (f: ConfigurationFinding): Expected => ({
  file: f.location.filePath,
  line: f.location.line ?? 0,
  keyPath: f.configKeyPath,
  kind: f.kind,
  status: f.status,
  maskedValue: f.maskedValue,
});

describe('workspace scan', () => {
  it('lists every dependency of the open folder after one command (SC-008)', async () => {
    const root = vscode.workspace.workspaceFolders?.[0]?.uri.fsPath;
    assert.ok(root, 'the suite must open the config-discovery fixture');
    const expected = JSON.parse(
      readFileSync(join(root, 'expected-findings.json'), 'utf8'),
    ) as Expected[];
    const api = await openOutboundLens();
    await api.whenPanelReady();

    await vscode.commands.executeCommand('outboundLens.scan');
    await api.whenScanFinished();

    const status = api.scanStatus();
    // The fixture holds one deliberately broken file.
    assert.equal(status.state, 'partial', JSON.stringify(status));
    const results = api.scanResults();
    assert.ok(
      validateWebviewMessage({
        protocolVersion: '1.7',
        type: 'host/scanResults',
        payload: results,
      }),
      'host/scanResults fails the contract',
    );
    assert.deepEqual(
      results.findings.map((f) => describeFinding(asExpected(f))),
      expected.map(describeFinding),
    );
    // Every result is placed with an application, or listed as shared or unattributed.
    const organised = new Set(
      [...results.attributions, ...results.unassigned].flatMap((record) => record.findingIds),
    );
    const found = [...results.findings, ...results.sourceFindings].map((f) => f.id);
    assert.deepEqual([...organised].sort(), found.sort());
    // The panel is still alive and answering after receiving the results.
    await api.pingWebview();
  });

  it('opens the code behind a source reference at its line and column', async () => {
    const api = await openOutboundLens();
    const reference = api
      .scanResults()
      .sourceFindings.find((f) => f.location.filePath === 'SourceSample/Client.cs');
    assert.ok(reference?.declaredAt, 'the fixture has a reference with a declaration');

    for (const [target, location] of [
      ['use', reference.location],
      ['declaration', reference.declaredAt],
    ] as const) {
      const outcome = api.injectRawWebviewMessage({
        protocolVersion: '1.7',
        type: 'webview/openSource',
        payload: { workspaceFolder: reference.workspaceFolder, findingId: reference.id, target },
      });
      assert.ok(outcome.accepted);

      const cursor = await waitFor(
        () => {
          const editor = vscode.window.activeTextEditor;
          return editor?.document.uri.fsPath.endsWith('Client.cs') &&
            editor.selection.active.line === location.line - 1
            ? editor.selection.active
            : undefined;
        },
        10_000,
        `the editor at the ${target}`,
      );
      assert.equal(cursor.character, location.column - 1);
    }
  });

  it('keeps paths, keys and values out of the log (FR-016a)', async () => {
    const api = await openOutboundLens();
    const log = api.logOutput().join('\n');

    assert.match(log, /analyzer\.scan /);
    const root = vscode.workspace.workspaceFolders?.[0]?.uri.fsPath ?? 'config-discovery';
    for (const forbidden of [
      root,
      'appsettings',
      'Client.cs',
      'SourceSample',
      'OrdersApi',
      '.invalid',
      'fixture-password',
      'OUTBOUNDLENS_CANARY',
    ]) {
      assert.ok(!log.includes(forbidden), `the log contains ${forbidden}`);
    }
  });
});
