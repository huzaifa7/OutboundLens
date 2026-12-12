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

/**
 * Sinks that run script or write markup, banned in the panel (research R1, R2). The rule replaces the
 * general list for `src/webview`, so it repeats it.
 */
const webviewRestrictedSyntax = [
  ...restrictedSyntax,
  {
    selector: "CallExpression[callee.name='Function']",
    message: 'Function() is banned (Webview CSP forbids unsafe-eval).',
  },
  {
    selector: 'MemberExpression[property.name=/^(innerHTML|outerHTML)$/]',
    message: 'innerHTML and outerHTML are banned: render text, never HTML.',
  },
  {
    selector: "MemberExpression[property.name='insertAdjacentHTML']",
    message: 'insertAdjacentHTML is banned: render text, never HTML.',
  },
  {
    selector:
      "CallExpression[callee.object.name='document'][callee.property.name=/^(write|writeln)$/]",
    message: 'document.write is banned: render text, never HTML.',
  },
  {
    selector:
      'CallExpression[callee.name=/^(setTimeout|setInterval)$/][arguments.0.type=/^(Literal|TemplateLiteral)$/]',
    message: 'A string given to a timer runs as script: pass a function.',
  },
  {
    selector:
      "CallExpression[callee.object.name='window'][callee.property.name=/^(setTimeout|setInterval)$/][arguments.0.type=/^(Literal|TemplateLiteral)$/]",
    message: 'A string given to a timer runs as script: pass a function.',
  },
  {
    selector: "CallExpression[callee.object.name='window'][callee.property.name='open']",
    message: 'window.open is banned: the panel opens nothing itself.',
  },
  {
    selector:
      "AssignmentExpression[left.object.name=/^(location|document)$/][left.property.name=/^(location|href)$/], AssignmentExpression[left.name='location'], AssignmentExpression[left.object.object.name='window'][left.object.property.name='location'], AssignmentExpression[left.object.name='window'][left.property.name='location'], AssignmentExpression[left.object.name='location']",
    message: 'Assigning to location navigates the panel: it must never move.',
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
    files: [
      'src/webview/**/*.{ts,tsx}',
      'tests/webview-unit/**/*.{ts,tsx}',
      'tests/security/**/*.{ts,tsx}',
    ],
    ...reactHooks.configs.flat['recommended-latest'],
  },
  {
    files: ['src/webview/**/*.{ts,tsx}'],
    rules: { 'no-restricted-syntax': webviewRestrictedSyntax },
  },
  {
    files: ['**/*.mjs', '**/*.js'],
    ...tseslint.configs.disableTypeChecked,
  },
);
