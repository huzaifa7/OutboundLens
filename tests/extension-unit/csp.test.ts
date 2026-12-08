import { describe, expect, it, vi } from 'vitest';
import {
  buildContentSecurityPolicy,
  createNonce,
  renderWebviewHtml,
} from '../../src/extension/src/panel/csp.ts';

const SOURCE = 'https://file+.vscode-resource.vscode-cdn.net';

function directives(csp: string): Map<string, string> {
  return new Map(
    csp
      .split(';')
      .map((d) => d.trim())
      .filter(Boolean)
      .map((d) => {
        const [name = '', ...values] = d.split(/\s+/);
        return [name, values.join(' ')];
      }),
  );
}

describe('Webview content security policy (FR-024)', () => {
  it('contains exactly the minimum directives', () => {
    const csp = directives(buildContentSecurityPolicy(SOURCE, 'abc123abc123abc123abc1'));
    expect(Object.fromEntries(csp)).toEqual({
      'default-src': "'none'",
      'script-src': "'nonce-abc123abc123abc123abc1'",
      'style-src': SOURCE,
      'img-src': SOURCE,
      'font-src': SOURCE,
      'base-uri': "'none'",
      'form-action': "'none'",
    });
  });

  it('never allows eval, inline scripts or network connections', () => {
    const csp = buildContentSecurityPolicy(SOURCE, 'abc123abc123abc123abc1');
    expect(csp).not.toMatch(/unsafe-eval|unsafe-inline|connect-src|\*/);
  });

  it('draws every nonce from crypto.randomBytes, fresh per render', () => {
    const random = vi.fn((size: number) => Buffer.alloc(size, random.mock.calls.length));
    const first = createNonce(random);
    const second = createNonce(random);
    expect(random).toHaveBeenCalledTimes(2);
    expect(random.mock.calls[0]?.[0]).toBeGreaterThanOrEqual(16);
    expect(first).not.toBe(second);
    expect(first).toMatch(/^[A-Za-z0-9_-]{22,64}$/);
  });

  it('uses the real crypto source by default', () => {
    expect(createNonce()).not.toBe(createNonce());
  });

  it('renders the nonce on the only script tag and the policy in a meta element', () => {
    const html = renderWebviewHtml({
      cspSource: SOURCE,
      nonce: 'n0nce-n0nce-n0nce-n0nce',
      scriptUri: `${SOURCE}/dist/webview/main.js`,
      styleUri: `${SOURCE}/dist/webview/main.css`,
    });
    expect(html).toContain(
      `<meta http-equiv="Content-Security-Policy" content="${buildContentSecurityPolicy(SOURCE, 'n0nce-n0nce-n0nce-n0nce')}">`,
    );
    expect(html.match(/<script/g)).toHaveLength(1);
    expect(html).toContain(
      `<script type="module" nonce="n0nce-n0nce-n0nce-n0nce" src="${SOURCE}/dist/webview/main.js"></script>`,
    );
  });

  it('escapes attribute values', () => {
    const html = renderWebviewHtml({
      cspSource: SOURCE,
      nonce: 'n0nce-n0nce-n0nce-n0nce',
      scriptUri: 'x"><script>alert(1)</script>',
      styleUri: 'y',
    });
    expect(html.match(/<script/g)).toHaveLength(1);
  });
});
