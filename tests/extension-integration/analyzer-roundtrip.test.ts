import assert from 'node:assert/strict';
import { validateWebviewMessage } from '@outboundlens/contracts';
import { openOutboundLens, requestAnalyzerHealth } from '../editor-support/harness.ts';

describe('analyzer round-trip', () => {
  it('returns a schema-valid placeholder HealthResult in under 3 s (SC-011)', async () => {
    const api = await openOutboundLens();

    const { message, elapsedMs } = await requestAnalyzerHealth(api);

    assert.ok(validateWebviewMessage(message), 'host/analyzerHealth fails the contract');
    assert.equal(message.payload.state, 'ok', JSON.stringify(message.payload));
    assert.equal(message.payload.health.placeholder, true);
    console.log(`[SC-011] analyzer round-trip: ${elapsedMs.toFixed(0)} ms`);
    assert.ok(elapsedMs < 3000, `analyzer round-trip took ${elapsedMs.toFixed(0)} ms`);
  });
});
