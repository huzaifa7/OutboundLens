// Bundles the extension host into dist/extension.js: CommonJS for the VS Code extension host, with
// `vscode` provided at runtime. The contracts package is bundled in, so the VSIX ships no node_modules.
import { build } from 'esbuild';

await build({
  entryPoints: ['src/extension.ts'],
  outfile: 'dist/extension.js',
  bundle: true,
  platform: 'node',
  format: 'cjs',
  target: 'node22',
  external: ['vscode'],
  sourcemap: 'linked',
  legalComments: 'linked',
  // The bundle's first statement, so the activation time (SC-011) covers evaluating the whole bundle.
  // "use strict" comes first so the directive still applies to the whole file.
  banner: { js: '"use strict";\nvar __outboundLensBundleStart = performance.now();' },
  logLevel: 'warning',
});
