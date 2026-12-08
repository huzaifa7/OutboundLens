import assert from 'node:assert/strict';
import * as vscode from 'vscode';
import { EXTENSION_ID, openOutboundLens } from '../editor-support/harness.ts';

describe('activation', () => {
  it('activates on outboundLens.open and returns the test API', async () => {
    const api = await openOutboundLens();

    assert.equal(vscode.extensions.getExtension(EXTENSION_ID)?.isActive, true);
    assert.equal(typeof api.whenPanelReady, 'function');
    await api.whenPanelReady();
  });
});
