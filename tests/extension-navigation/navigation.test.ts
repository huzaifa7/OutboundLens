import assert from 'node:assert/strict';
import { join } from 'node:path';
import * as vscode from 'vscode';
import type { ConfigurationFinding, SourceFinding } from '@outboundlens/contracts';
import { openOutboundLens, waitFor } from '../editor-support/harness.ts';

type Finding = ConfigurationFinding | SourceFinding;

const panelColumn = (): vscode.ViewColumn | undefined =>
  vscode.window.tabGroups.all.find((group) =>
    group.tabs.some((tab) => tab.input instanceof vscode.TabInputWebview),
  )?.viewColumn;

function pathOf({ workspaceFolder, location }: Finding): string {
  const folder = vscode.workspace.workspaceFolders?.[workspaceFolder];
  assert.ok(folder, 'the finding is in an open folder');
  return join(folder.uri.fsPath, location.filePath);
}

/** Asks for a finding as the Webview does, and waits for the cursor to be on it. */
async function open(
  api: Awaited<ReturnType<typeof openOutboundLens>>,
  finding: Finding,
  placement?: 'beside',
): Promise<vscode.TextEditor> {
  const outcome = api.injectRawWebviewMessage({
    protocolVersion: '1.6',
    type: 'webview/openSource',
    payload: {
      workspaceFolder: finding.workspaceFolder,
      findingId: finding.id,
      target: 'use',
      ...(placement && { placement }),
    },
  });
  assert.ok(outcome.accepted);
  const path = pathOf(finding).toLowerCase();
  const line = (finding.location.line ?? 1) - 1;
  const character = (finding.location.column ?? 1) - 1;
  return waitFor(
    () => {
      const editor = vscode.window.activeTextEditor;
      return editor?.document.uri.fsPath.toLowerCase() === path &&
        editor.selection.active.line === line &&
        editor.selection.active.character === character
        ? editor
        : undefined;
    },
    10_000,
    `line ${String(line + 1)} of ${finding.location.filePath}`,
  );
}

describe('opening evidence (Feature 6)', () => {
  it('lands on the line of every finding, always beside OutboundLens (SC-002)', async function () {
    this.timeout(240_000);
    const api = await openOutboundLens();
    await api.whenPanelReady();
    await vscode.commands.executeCommand('outboundLens.scan');
    await api.whenScanFinished();
    const { findings, sourceFindings } = api.scanResults();
    const all = [...findings, ...sourceFindings].filter((f) => f.location.line !== undefined);
    assert.ok(findings.length > 0 && sourceFindings.length > 0, 'both kinds were found');
    const ours = panelColumn();
    assert.ok(ours, 'OutboundLens is open');

    const columns = new Set<vscode.ViewColumn | undefined>();
    for (const finding of all) columns.add((await open(api, finding, 'beside')).viewColumn);

    assert.equal(columns.size, 1, 'every file opened in the same column');
    assert.ok(!columns.has(ours), 'none opened over OutboundLens');
    // Each preview took the place of the one before (FR-017).
    const used = vscode.window.tabGroups.all.find((group) => columns.has(group.viewColumn));
    assert.deepEqual(
      used?.tabs.map((tab) => tab.isPreview),
      [true],
    );
  });

  it('opens from the list where files have always opened', async () => {
    const api = await openOutboundLens();
    const { findings, sourceFindings } = api.scanResults();

    for (const finding of [findings[0], sourceFindings[0]]) {
      assert.ok(finding);
      // Back to OutboundLens, as when the developer is using its list.
      await vscode.commands.executeCommand('outboundLens.open');
      const ours = await waitFor(
        () =>
          vscode.window.tabGroups.activeTabGroup.activeTab?.input instanceof vscode.TabInputWebview
            ? panelColumn()
            : undefined,
        10_000,
        'OutboundLens to be in front',
      );

      assert.equal((await open(api, finding)).viewColumn, ours);
    }
  });
});
