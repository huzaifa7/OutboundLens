import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import * as vscode from 'vscode';
import { validateWebviewMessage, type ConfigurationFinding } from '@outboundlens/contracts';
import { openOutboundLens } from '../editor-support/harness.ts';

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
        protocolVersion: '1.1',
        type: 'host/scanResults',
        payload: results,
      }),
      'host/scanResults fails the contract',
    );
    assert.deepEqual(
      results.findings.map((f) => describeFinding(asExpected(f))),
      expected.map(describeFinding),
    );
    // The panel is still alive and answering after receiving the results.
    await api.pingWebview();
  });

  it('keeps paths, keys and values out of the log (FR-016a)', async () => {
    const api = await openOutboundLens();
    const log = api.logOutput().join('\n');

    assert.match(log, /analyzer\.scan /);
    const root = vscode.workspace.workspaceFolders?.[0]?.uri.fsPath ?? 'config-discovery';
    for (const forbidden of [
      root,
      'appsettings',
      'OrdersApi',
      '.invalid',
      'fixture-password',
      'OUTBOUNDLENS_CANARY',
    ]) {
      assert.ok(!log.includes(forbidden), `the log contains ${forbidden}`);
    }
  });
});
