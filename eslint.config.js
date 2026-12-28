import js from '@eslint/js';
import globals from 'globals';

export default [
  { ignores: ['public/vendor/', 'test-results/', 'playwright-report/'] },
  js.configs.recommended,
  {
    rules: {
      'no-unused-vars': ['error', { argsIgnorePattern: '^_' }],
      eqeqeq: ['error', 'smart'],
      'no-eval': 'error',
      'no-implied-eval': 'error',
    },
  },
  { files: ['public/**/*.js'], languageOptions: { globals: globals.browser } },
  {
    files: ['*.{js,mjs}', 'test/**', 'tools/**'],
    languageOptions: { globals: { ...globals.node, ...globals.browser } },
  },
];
