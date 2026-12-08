// @ts-check
import reactHooks from 'eslint-plugin-react-hooks';
import tseslint from 'typescript-eslint';

const restrictedSyntax = [
  'error',
  {
    selector: "JSXAttribute[name.name='dangerouslySetInnerHTML']",
    message: 'dangerouslySetInnerHTML is banned: render text, never HTML (research R6).',
  },
  {
    selector: "CallExpression[callee.name='eval']",
    message: 'eval is banned (Webview CSP forbids unsafe-eval).',
  },
  {
    selector: "NewExpression[callee.name='Function']",
    message: 'new Function is banned (Webview CSP forbids unsafe-eval).',
  },
];

export default tseslint.config(
  {
    ignores: [
      '**/node_modules/**',
      '**/dist/**',
      '**/build/**',
      'artifacts/**',
      'coverage/**',
      '.vscode-test/**',
      'out/**',
      '**/bin/**',
      '**/obj/**',
      'tests/fixtures/**',
      'src/contracts/src/generated/**',
      '.specify/**',
      '.claude/**',
      'specs/**',
    ],
  },
  ...tseslint.configs.strictTypeChecked,
  {
    languageOptions: {
      parserOptions: {
        projectService: true,
        tsconfigRootDir: import.meta.dirname,
      },
    },
    rules: {
      'no-restricted-syntax': restrictedSyntax,
      'no-implied-eval': 'off',
      '@typescript-eslint/no-implied-eval': 'error',
      '@typescript-eslint/restrict-template-expressions': ['error', { allowNumber: true }],
    },
  },
  {
    files: ['src/webview/**/*.{ts,tsx}', 'tests/webview-unit/**/*.{ts,tsx}'],
    ...reactHooks.configs.flat['recommended-latest'],
  },
  {
    files: ['**/*.mjs', '**/*.js'],
    ...tseslint.configs.disableTypeChecked,
  },
);
