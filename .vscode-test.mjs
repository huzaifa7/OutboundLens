// VS Code editor test harnesses (research R15, FR-029): run in the current stable VS Code with the
// extension under development. Test sources in tests/extension-{integration,e2e} are bundled to CommonJS
// by tests/build-editor-tests.mjs first, because the extension host loads `vscode` through require().
// Tests are never retried (FR-029a). A synthetic canary secret is planted in the editor environment
// so the suites can prove it never reaches any log (SC-008).
import { mkdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { defineConfig } from '@vscode/test-cli';
import { generateLifecycleFixture } from './tests/fixtures/lifecycle/generate.mjs';

const CANARY = 'OUTBOUNDLENS_CANARY_SECRET_9f3c';

// VS Code's built-in AI services are busy during startup and compete with the activation being timed
// (SC-011), so the test editor runs with them turned off. --disable-extensions does not cover them.
const userDataDir = resolve(import.meta.dirname, '.vscode-test', 'user-data');
mkdirSync(join(userDataDir, 'User'), { recursive: true });
writeFileSync(
  join(userDataDir, 'User', 'settings.json'),
  JSON.stringify({ 'chat.disableAIFeatures': true }),
);

// The large workspace of the lifecycle suite (cancellation, responsiveness, file changes): generated once.
const lifecycleWorkspace = generateLifecycleFixture(
  resolve(import.meta.dirname, '.vscode-test', 'lifecycle-workspace'),
);

const common = {
  // The newest stable VS Code, or the one named here: CI runs the suites again on the minimum the
  // extension supports (Feature 9, spec FR-025).
  version: process.env.OUTBOUNDLENS_VSCODE_VERSION ?? 'stable',
  extensionDevelopmentPath: 'src/extension',
  launchArgs: [
    '--disable-extensions',
    '--disable-workspace-trust',
    `--user-data-dir=${userDataDir}`,
  ],
  env: { OUTBOUNDLENS_CANARY: CANARY },
  mocha: { ui: 'bdd', retries: 0, timeout: 60_000 },
};

export default defineConfig([
  {
    ...common,
    label: 'extension-integration',
    files: 'out/editor-tests/extension-integration/**/*.test.cjs',
    // The folder the scan tests analyse; the other tests do not depend on it.
    workspaceFolder: 'tests/fixtures/config-discovery',
  },
  {
    ...common,
    // Opens files from a scan of the two reference fixtures together.
    label: 'extension-navigation',
    files: 'out/editor-tests/extension-navigation/**/*.test.cjs',
    workspaceFolder: 'tests/extension-navigation/reference.code-workspace',
  },
  {
    ...common,
    // Scans a large generated workspace, so that a scan lasts long enough to cancel and to time.
    label: 'extension-lifecycle',
    files: 'out/editor-tests/extension-lifecycle/**/*.test.cjs',
    workspaceFolder: lifecycleWorkspace,
    mocha: { ...common.mocha, timeout: 180_000 },
  },
  {
    ...common,
    label: 'extension-e2e',
    files: 'out/editor-tests/extension-e2e/**/*.test.cjs',
    workspaceFolder: 'tests/fixtures/config-discovery',
  },
]);
