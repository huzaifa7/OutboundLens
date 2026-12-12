import { describe, expect, it, vi } from 'vitest';
import { CSP_SOURCE } from './fake-vscode-module.ts';
import {
  buildContentSecurityPolicy,
  createNonce,
  renderWebviewHtml,
} from '../../src/extension/src/panel/csp.ts';

const SOURCE = CSP_SOURCE;

function directives(csp: string): Record<string, string> {
  return Object.fromEntries(
    csp
      .split(';')
      .map((directive) => directive.trim())
      .filter(Boolean)
      .map((directive) => {
        const [name = '', ...values] = directive.split(/\s+/);
        return [name, values.join(' ')];
      }),
  );
}

const page = (nonce = 'n0nce-n0nce-n0nce-n0nce'): string =>
  renderWebviewHtml({
    cspSource: SOURCE,
    nonce,
    scriptUri: `${SOURCE}/ext/dist/webview/main.js`,
    styleUri: `${SOURCE}/ext/dist/webview/main.css`,
  });

describe('the policy, directive by directive (FR-001)', () => {
  const nonce = 'abc123abc123abc123abc1';
  const policy = directives(buildContentSecurityPolicy(SOURCE, nonce));

  it('holds exactly these directives and no others', () => {
    expect(Object.keys(policy).sort()).toEqual([
      'base-uri',
      'default-src',
      'font-src',
      'form-action',
      'img-src',
      'script-src',
      'style-src',
    ]);
  });

  it.each<[string, string]>([
    ['default-src', "'none'"],
    ['script-src', `'nonce-${nonce}'`],
    ['style-src', SOURCE],
    ['img-src', SOURCE],
    ['font-src', SOURCE],
    ['base-uri', "'none'"],
    ['form-action', "'none'"],
  ])('has %s exactly %s', (name, value) => {
    expect(policy[name]).toBe(value);
  });

  it('allows no network, frame, worker, media, object or inline source', () => {
    const csp = buildContentSecurityPolicy(SOURCE, nonce);
    for (const forbidden of [
      'connect-src',
      'frame-src',
      'child-src',
      'worker-src',
      'media-src',
      'object-src',
      'manifest-src',
      'unsafe-inline',
      'unsafe-eval',
      'unsafe-hashes',
      'strict-dynamic',
      'data:',
      'blob:',
      'http:',
      'https://',
      'ws:',
      '*',
    ]) {
      // The product's own source is the one address that is allowed to appear.
      expect(csp.split(SOURCE).join(''), forbidden).not.toContain(forbidden);
    }
  });

  it('lets only the product itself supply script, style, image and font', () => {
    for (const name of ['style-src', 'img-src', 'font-src']) {
      expect(policy[name]?.split(' ')).toEqual([SOURCE]);
    }
    expect(policy['script-src']?.split(' ')).toHaveLength(1);
  });
});

describe('the nonce and the page (FR-001)', () => {
  it('is different for every render', () => {
    const nonces = new Set(Array.from({ length: 200 }, () => createNonce()));
    expect(nonces.size).toBe(200);
  });

  it('puts the nonce on the one script, with no inline body', () => {
    const html = page();
    const scripts = [...html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script[^>]*>/gi)];
    expect(scripts).toHaveLength(1);
    expect(scripts[0]?.[1]).toContain('nonce="n0nce-n0nce-n0nce-n0nce"');
    expect(scripts[0]?.[2]).toBe('');
  });

  it('has no event-handler attribute, no inline style and no remote address', () => {
    const html = page();
    expect(html).not.toMatch(/\son[a-z]+\s*=/i);
    expect(html).not.toMatch(/\sstyle\s*=/i);
    const addresses = [...html.matchAll(/(?:src|href|action)="([^"]*)"/g)].map((match) => match[1]);
    for (const address of addresses) {
      expect(address?.startsWith(SOURCE), `${address ?? ''} is not the product's own`).toBe(true);
    }
    expect(html).not.toMatch(/https?:\/\/(?!file\+\.vscode-resource)/);
  });
});

describe('what the panel asks the editor for (FR-003)', () => {
  async function open() {
    // A fresh copy of the panel module each time: it remembers the panel it opened.
    vi.resetModules();
    const { created } = await import('./fake-vscode-module.ts');
    const { OutboundLensPanel } = await import('../../src/extension/src/panel/panel.ts');
    const vscode = await import('vscode');
    const session = { attach: vi.fn(), detach: vi.fn() };
    const router = { route: vi.fn() };
    const logger = { info: vi.fn() };
    OutboundLensPanel.show(
      vscode.Uri.file('/ext'),
      session as never,
      router as never,
      logger as never,
    );
    const record = created[0];
    if (!record) throw new Error('the panel was not created');
    return record;
  }

  it('limits local resources to the one built-assets folder and nothing wider', async () => {
    const { options } = await open();
    expect(options.localResourceRoots?.map((root) => root.path)).toEqual(['/ext/dist/webview']);
  });

  it('runs scripts, because the panel is an application, and keeps nothing while hidden', async () => {
    const { options } = await open();
    expect(options.enableScripts).toBe(true);
    expect(options.retainContextWhenHidden).toBe(false);
  });

  it('loads its script and style from inside that folder, under the nonce policy', async () => {
    const { html } = await open();
    expect(html).toContain(`src="${SOURCE}/ext/dist/webview/main.js"`);
    expect(html).toContain(`href="${SOURCE}/ext/dist/webview/main.css"`);
    const meta = /Content-Security-Policy" content="([^"]*)"/.exec(html)?.[1] ?? '';
    expect(directives(meta)['default-src']).toBe("'none'");
  });
});
