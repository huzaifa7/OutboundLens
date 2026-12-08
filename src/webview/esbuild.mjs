// Bundles the Webview into the extension's dist/webview (main.js + main.css), loaded under the
// panel's nonce-based CSP: one ES module script, one stylesheet, no inline code.
import { build } from 'esbuild';

await build({
  entryPoints: { main: 'src/main.tsx' },
  outdir: '../extension/dist/webview',
  bundle: true,
  platform: 'browser',
  format: 'esm',
  target: 'es2022',
  jsx: 'automatic',
  minify: true,
  sourcemap: 'linked',
  legalComments: 'linked',
  define: { 'process.env.NODE_ENV': '"production"' },
  inject: [],
  loader: { '.css': 'css' },
  logLevel: 'warning',
});
