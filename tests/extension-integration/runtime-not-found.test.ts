import assert from 'node:assert/strict';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import * as vscode from 'vscode';
import {
  EXTENSION_ID,
  openOutboundLens,
  requestAnalyzerHealth,
} from '../editor-support/harness.ts';

describe('missing .NET runtime', () => {
  const setting = (): vscode.WorkspaceConfiguration =>
    vscode.workspace.getConfiguration('outboundLens');

  afterEach(async () => {
    await setting().update('dotnetPath', undefined, vscode.ConfigurationTarget.Global);
  });

  it('reports analyzer.runtime_not_found and keeps the extension active', async () => {
    const api = await openOutboundLens();
    const missing = join(
      tmpdir(),
      'outboundlens-no-such-dir',
      process.platform === 'win32' ? 'dotnet.exe' : 'dotnet',
    );
    await setting().update('dotnetPath', missing, vscode.ConfigurationTarget.Global);

    const { message } = await requestAnalyzerHealth(api);

    assert.equal(message.payload.state, 'error');
    assert.equal(message.payload.diagnostic.code, 'analyzer.runtime_not_found');
    assert.doesNotMatch(message.payload.diagnostic.message, /outboundlens-no-such-dir/);
    assert.equal(vscode.extensions.getExtension(EXTENSION_ID)?.isActive, true);
  });
});
