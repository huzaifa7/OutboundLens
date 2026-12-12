import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

// Tests are never retried to hide failures (FR-029a).
export default defineConfig({
  test: {
    retry: 0,
    projects: [
      {
        test: {
          name: 'scripts-unit',
          include: ['tests/scripts-unit/**/*.test.ts'],
          environment: 'node',
          retry: 0,
        },
      },
      {
        test: {
          name: 'extension-unit',
          include: ['tests/extension-unit/**/*.test.ts'],
          environment: 'node',
          retry: 0,
        },
      },
      {
        test: {
          name: 'webview-unit',
          include: ['tests/webview-unit/**/*.test.{ts,tsx}'],
          environment: 'jsdom',
          retry: 0,
        },
      },
      {
        test: {
          name: 'security',
          // The panel's own code imports `vscode`, which exists only inside the editor.
          alias: [
            {
              find: /^vscode$/,
              replacement: fileURLToPath(
                new URL('./tests/security/fake-vscode-module.ts', import.meta.url),
              ),
            },
          ],
          include: ['tests/security/**/*.test.{ts,tsx}'],
          environment: 'jsdom',
          retry: 0,
        },
      },
    ],
  },
});
