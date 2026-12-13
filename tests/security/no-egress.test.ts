import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { describe, expect, it } from 'vitest';

/**
 * The product sends nothing out and collects no telemetry (spec FR-012), and asks for only what its
 * documented functions need (FR-013). Both are checked from the source, so a change that adds a
 * network call, a telemetry module, a wider capability or a way to write to disk fails here.
 */

const FOLDERS = [join('src', 'extension', 'src'), join('src', 'webview', 'src')];

function sourcesIn(directory: string): string[] {
  return readdirSync(directory).flatMap((name) => {
    const path = join(directory, name);
    if (statSync(path).isDirectory()) return sourcesIn(path);
    return /\.(ts|tsx)$/.test(name) ? [path] : [];
  });
}

/** Code without comments, so a word in a comment cannot cause or hide a match. */
function code(path: string): string {
  return readFileSync(path, 'utf8')
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/(^|[^:'"`])\/\/.*$/gm, '$1');
}

const files = FOLDERS.flatMap(sourcesIn).map((path) => ({
  path: relative('.', path).replace(/\\/g, '/'),
  text: code(path),
}));

/** Every module a file asks for. */
function modulesOf(text: string): string[] {
  return [
    ...text.matchAll(/\bfrom\s+['"]([^'"]+)['"]/g),
    ...text.matchAll(/\bimport\s*\(\s*['"]([^'"]+)['"]/g),
    ...text.matchAll(/\brequire\s*\(\s*['"]([^'"]+)['"]/g),
    ...text.matchAll(/^\s*import\s+['"]([^'"]+)['"]/gm),
  ].map((match) => match[1] ?? '');
}

const NETWORK_MODULES = [
  /^(node:)?(http|https|http2|net|tls|dns|dgram|cluster)$/,
  /^(undici|axios|node-fetch|got|superagent|request|ws|socket\.io.*|isomorphic-fetch|cross-fetch)$/,
];

const TELEMETRY_MODULES = [
  /telemetry/i,
  /applicationinsights/i,
  /@sentry\//i,
  /posthog|mixpanel|amplitude|segment|datadog|newrelic|bugsnag|rollbar|logrocket/i,
];

const NETWORK_CALLS: readonly [string, RegExp][] = [
  ['fetch(', /(^|[^\w.$])fetch\s*\(/],
  ['window.fetch', /\b(window|globalThis|self)\s*\.\s*fetch\b/],
  ['XMLHttpRequest', /\bXMLHttpRequest\b/],
  ['WebSocket', /\bWebSocket\b/],
  ['EventSource', /\bEventSource\b/],
  ['sendBeacon', /\bsendBeacon\b/],
  ['navigator.serviceWorker', /\bserviceWorker\b/],
];

const TELEMETRY_CALLS: readonly [string, RegExp][] = [
  ['env.telemetry', /\benv\s*\.\s*(telemetry|isTelemetryEnabled|onDidChangeTelemetryEnabled)\b/],
  ['createTelemetryLogger', /\bcreateTelemetryLogger\b/],
  ['telemetry reporter', /TelemetryReporter|TelemetryLogger|TelemetrySender/],
];

/** Ways to put anything on disk or in the editor's stored state (FR-010: nothing is written). */
const STORAGE_WRITES: readonly [string, RegExp][] = [
  ['writeFile', /\bwriteFile(Sync)?\b/],
  ['appendFile', /\bappendFile(Sync)?\b/],
  ['createWriteStream', /\bcreateWriteStream\b/],
  ['fs.copy/rename/mkdir', /\b(copyFile|rename|mkdir|rm|rmdir|unlink|truncate)(Sync)?\s*\(/],
  ['globalState', /\bglobalState\b/],
  ['workspaceState', /\bworkspaceState\b/],
  ['secrets', /\bcontext\s*\.\s*secrets\b/],
  ['localStorage', /\b(localStorage|sessionStorage|indexedDB)\b/],
  ['document.cookie', /\bdocument\s*\.\s*cookie\b/],
  ['vscode.getState/setState', /\b(getState|setState)\s*\(/],
];

describe('the sources are found', () => {
  it('reads both the extension and the panel', () => {
    expect(
      files.filter(({ path }) => path.startsWith('src/extension/src/')).length,
    ).toBeGreaterThan(10);
    expect(files.filter(({ path }) => path.startsWith('src/webview/src/')).length).toBeGreaterThan(
      10,
    );
  });
});

describe('nothing is sent out (FR-012)', () => {
  it('imports no network module', () => {
    const found = files.flatMap(({ path, text }) =>
      modulesOf(text)
        .filter((module) => NETWORK_MODULES.some((pattern) => pattern.test(module)))
        .map((module) => `${path} imports ${module}`),
    );
    expect(found).toEqual([]);
  });

  it('imports no telemetry module', () => {
    const found = files.flatMap(({ path, text }) =>
      modulesOf(text)
        .filter((module) => TELEMETRY_MODULES.some((pattern) => pattern.test(module)))
        .map((module) => `${path} imports ${module}`),
    );
    expect(found).toEqual([]);
  });

  it.each(NETWORK_CALLS)('makes no network call with %s', (_name, pattern) => {
    expect(files.filter(({ text }) => pattern.test(text)).map(({ path }) => path)).toEqual([]);
  });

  it.each(TELEMETRY_CALLS)('uses no telemetry facility: %s', (_name, pattern) => {
    expect(files.filter(({ text }) => pattern.test(text)).map(({ path }) => path)).toEqual([]);
  });

  it('starts only the local analyzer, from the one file that does', () => {
    const spawners = files
      .filter(({ text }) =>
        modulesOf(text).some((module) => /^(node:)?child_process$/.test(module)),
      )
      .map(({ path }) => path);
    expect(spawners).toEqual(['src/extension/src/analyzer/child-process.ts']);
  });

  it('catches each kind of use in a sample (so a clean scan means something)', () => {
    const samples: Record<string, string> = {
      'fetch(': "await fetch('x');",
      'window.fetch': "window.fetch('x');",
      XMLHttpRequest: 'new XMLHttpRequest();',
      WebSocket: "new WebSocket('x');",
      EventSource: "new EventSource('x');",
      sendBeacon: "navigator.sendBeacon('x');",
      'navigator.serviceWorker': 'navigator.serviceWorker.register();',
    };
    for (const [name, pattern] of NETWORK_CALLS)
      expect(pattern.test(samples[name] ?? ''), name).toBe(true);
    expect(modulesOf("import https from 'node:https';")).toEqual(['node:https']);
    expect(NETWORK_MODULES.some((p) => p.test('node:https'))).toBe(true);
    expect(TELEMETRY_MODULES.some((p) => p.test('@vscode/extension-telemetry'))).toBe(true);
  });
});

// The source checks above say nothing about what the bundler pulled in, so the built file that ships
// is read as well (Feature 10, research R7). Needs `npm run build`.
describe('the built extension that ships (spec FR-009)', () => {
  const bundle = readFileSync(join('src', 'extension', 'dist', 'extension.js'), 'utf8');

  it('is the built extension', () => {
    expect(modulesOf(bundle)).toContain('vscode');
  });

  it('asks for no network module', () => {
    expect(
      modulesOf(bundle).filter((m) => NETWORK_MODULES.some((pattern) => pattern.test(m))),
    ).toEqual([]);
  });

  it.each(NETWORK_CALLS)('makes no network call with %s', (_name, pattern) => {
    expect(pattern.exec(bundle)?.[0]).toBeUndefined();
  });
});

describe('nothing is stored (FR-010)', () => {
  it.each(STORAGE_WRITES)('has no %s', (_name, pattern) => {
    expect(files.filter(({ text }) => pattern.test(text)).map(({ path }) => path)).toEqual([]);
  });
});

describe('the package asks for what its functions need (FR-013)', () => {
  const manifest = JSON.parse(readFileSync(join('src', 'extension', 'package.json'), 'utf8')) as {
    activationEvents: unknown;
    capabilities: unknown;
    contributes: Record<string, unknown>;
    dependencies?: unknown;
    extensionDependencies?: unknown;
    extensionPack?: unknown;
    enabledApiProposals?: unknown;
  };

  it('activates only when a command is run', () => {
    expect(manifest.activationEvents).toEqual([]);
  });

  it('says it cannot run in a restricted or a virtual workspace', () => {
    expect(manifest.capabilities).toEqual({
      untrustedWorkspaces: {
        supported: false,
        description:
          'OutboundLens starts a local .NET analyzer process, so it is disabled in Restricted Mode.',
      },
      virtualWorkspaces: false,
    });
  });

  it('contributes only the two commands and the one setting', () => {
    expect(Object.keys(manifest.contributes).sort()).toEqual(['commands', 'configuration']);
    expect(
      (manifest.contributes['commands'] as { command: string }[]).map((c) => c.command),
    ).toEqual(['outboundLens.open', 'outboundLens.scan']);
    const configuration = manifest.contributes['configuration'] as {
      properties: Record<string, { scope?: string }>;
    };
    expect(Object.keys(configuration.properties)).toEqual(['outboundLens.dotnetPath']);
    // Only user and machine settings may name the program that is started; a workspace cannot.
    expect(configuration.properties['outboundLens.dotnetPath']?.scope).toBe('machine');
  });

  it('declares no runtime dependency, extension dependency or proposed interface', () => {
    expect(manifest.dependencies).toBeUndefined();
    expect(manifest.extensionDependencies).toBeUndefined();
    expect(manifest.extensionPack).toBeUndefined();
    expect(manifest.enabledApiProposals).toBeUndefined();
  });
});
