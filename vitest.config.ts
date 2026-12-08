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
    ],
  },
});
